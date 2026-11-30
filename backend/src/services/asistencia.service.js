const { prisma } = require('../config/database');
const { getSocketIO } = require('../socket/socketManager');
const { habilitada } = require('./dispositivos.service');
const { TIPOS_SIN_REPORTE_CIERRE, TIPOS_AUTOMATICOS } = require('./priorizacion.service');
const novedadesAutomaticas = require('./novedadesAutomaticas.service');
const geovalidacion = require('./geovalidacion.service');
const { ROLES } = require('../constants/roles');
const { salaInstalacion, salaAdmin, salaCentral } = require('../constants/salas');
const { empresaActual } = require('../config/tenant');
const { toleranciaInstalacion } = require('../constants/cobertura');

const { ahoraChile, sumarDias, aFechaDB, inicioDiaChile, finDiaChile, intervaloTurno, turnoVigente, instanteChile } = require('../utils/fechaChile');

// Distancia máxima (m) a la que un marcaje fuera de la geocerca todavía pasa a revisión del supervisor.
// Más lejos se rechaza. Si la geocerca de la instalación es más grande, manda su radio.
const DISTANCIA_MAX_REVISION_M = 300;


// La misma selección alimenta el marcaje y la pantalla del guardia.
const ordenarTurnos = (a, b) => intervaloTurno(a).inicio - intervaloTurno(b).inicio
  || String(a.id).localeCompare(String(b.id));

const buscarTurnos = (db, usuario_id, ahora, instalacion_id) => {
  const { fecha } = ahoraChile(ahora);
  return db.turno.findMany({
    where: {
      usuario_id,
      ...(instalacion_id && { instalacion_id }),
      fecha: { gte: aFechaDB(sumarDias(fecha, -1)), lte: aFechaDB(sumarDias(fecha, 1)) },
      estado: { not: 'cancelado' },
    },
    include: { instalacion: true },
  });
};

const seleccionarVigente = (turnos, abiertas, ahora) => {
  const vigentes = turnos.filter((t) => turnoVigente(t, ahora, toleranciaInstalacion(t.instalacion)));
  if (vigentes.length > 1) console.warn('[Asistencia] Varios turnos elegibles:', vigentes.map((t) => t.id));
  return vigentes.sort((a, b) =>
    Number(abiertas.some((x) => x.turno_id === b.id)) - Number(abiertas.some((x) => x.turno_id === a.id))
    || ordenarTurnos(a, b))[0];
};

const buscarAbiertas = (db, usuario_id) => db.asistencia.findMany({
  where: { usuario_id, hora_salida: null },
  include: { turno: { include: { instalacion: true } } },
  orderBy: [{ hora_entrada: 'asc' }, { id: 'asc' }],
});

// Entradas olvidadas: si el turno terminó hace más de GRACIA_CIERRE_HORAS, la
// asistencia se cierra a la hora de término del turno (no a la hora actual) y
// se marca 'cierre_automatico' para revisión del supervisor. El margen evita
// cortar a quien se quedó haciendo horas extra.
const GRACIA_CIERRE_HORAS = 2;
const METODO_CIERRE_AUTOMATICO = 'cierre_automatico';

const cerrarVencidas = async (db, abiertas, ahora) => {
  const vigentes = [];
  const cerradas = [];
  for (const a of abiertas) {
    if (!a.turno) { vigentes.push(a); continue; } // sin turno cargado no se puede evaluar
    const { fin } = intervaloTurno(a.turno);
    if (ahora.getTime() - fin.getTime() <= GRACIA_CIERRE_HORAS * 3600000) {
      vigentes.push(a);
      continue;
    }
    const entrada = new Date(a.hora_entrada);
    const salida = entrada > fin ? entrada : fin;
    await db.asistencia.update({
      where: { id: a.id },
      data: {
        hora_salida: salida,
        metodo_salida: METODO_CIERRE_AUTOMATICO,
        horas_trabajadas: parseFloat(((salida - entrada) / 3600000).toFixed(2)),
        horas_extra: 0,
      },
    });
    console.warn('[Asistencia] Cierre automático de entrada olvidada:', a.id, 'turno', a.turno_id);
    await novedadesAutomaticas.alCierreAutomatico(db, a.turno, salida);
    cerradas.push({ ...a, hora_salida: salida, metodo_salida: METODO_CIERRE_AUTOMATICO });
  }
  return { vigentes, cerradas };
};

const resumenCierre = (c) => ({
  asistencia_id: c.id,
  fecha: new Date(c.turno.fecha).toISOString().slice(0, 10),
  hora_inicio: c.turno.hora_inicio,
  hora_fin: c.turno.hora_fin,
  instalacion: c.turno.instalacion?.nombre || null,
});

const advertirDuplicadas = (abiertas) => {
  if (abiertas.length > 1) console.warn('[Asistencia] Asistencias abiertas duplicadas:', abiertas.map((a) => a.id));
};

/**
 * Entrada desde TABLET (dispositivo fijo en instalación).
 * Solo GGSS en pauta. El flag es_fallback = false, dispositivo_usado = 'tablet'.
 */
const registrarEntradaTablet = async (data, user) => {
  return registrarEntrada({ ...data, metodo: 'tablet', dispositivo: 'tablet' }, user, false);
};

/**
 * Entrada desde MÓVIL (fallback cuando la tablet no está disponible).
 * - GGSS con pauta vigente: siempre puede, flag es_fallback = true.
 * - GGSS sin pauta (libre): SOLO si tiene solicitud de turno aprobada para hoy.
 */
const registrarEntradaFallback = async (data, user) => {
  if (user.rol === ROLES.GGSS && !(await require('./turnos.service').tienePautaVigente(user.id))) {
    const { tieneturnoAprobadoHoy } = require('./solicitudes.service');
    const tieneAprobado = await tieneturnoAprobadoHoy(user.id);
    if (!tieneAprobado) {
      throw Object.assign(
        new Error('No tienes un turno aprobado para hoy. Solicita un turno a tu supervisor.'),
        { statusCode: 403 },
      );
    }
  }
  return registrarEntrada({ ...data, metodo: 'fallback_telefono', dispositivo: 'mobil_empresa' }, user, true);
};

const registrarEntrada = async (data, user, esFallbackOverride = null) => {
  const { instalacion_id, metodo, latitud, longitud, precision_m, dispositivo } = data;
  const usuario_id = user?.id || data.usuario_id;
  const politica = habilitada();
  const equipo = politica ? user?.equipoCorporativo : null;
  const desdeTablet = esFallbackOverride === false;
  if (politica && desdeTablet && !equipo) {
    throw Object.assign(new Error('El marcaje en tablet requiere un equipo corporativo enrolado.'), { statusCode: 403 });
  }
  // Con la política activa el método tablet solo lo acredita la ruta dedicada.
  const metodoReal = politica && !desdeTablet && metodo === 'tablet' ? 'fallback_telefono' : metodo;

  const resultado = await prisma.$transaction(async (db) => {
    // Bloqueo por guardia compartido entre procesos; evita dos entradas simultáneas.
    // ReadCommitted permite ver la entrada que confirmó quien tenía el bloqueo.
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${usuario_id}))`;
    const ahora = new Date();
    const { vigentes: abiertas } = await cerrarVencidas(db, await buscarAbiertas(db, usuario_id), ahora);
    advertirDuplicadas(abiertas);
    const turnos = await buscarTurnos(db, usuario_id, ahora, instalacion_id);
    const turno = seleccionarVigente(turnos, abiertas, ahora);
    const otraAbierta = abiertas.find((a) => a.turno_id !== turno?.id);
    if (otraAbierta) {
      throw Object.assign(new Error(`Ya tienes una entrada abierta en el turno ${otraAbierta.turno_id}; marca salida antes de iniciar otro`), { statusCode: 409 });
    }
    if (desdeTablet && turno && equipo?.instalacion_id && equipo.instalacion_id !== turno.instalacion_id) {
      throw Object.assign(new Error('El equipo corporativo está asociado a otra instalación.'), { statusCode: 403 });
    }
    const mismaAbierta = abiertas.find((a) => a.turno_id === turno?.id);
    if (mismaAbierta) return { asistencia: mismaAbierta };
    if (!turno) {
      throw Object.assign(new Error('No tienes un turno vigente en esta instalación (entrada permitida desde 15 minutos antes).'), { statusCode: 400 });
    }
    if (turno.instalacion?.estado === 'inactivo') {
      throw Object.assign(new Error('La instalación de este turno fue desactivada. Tu supervisor debe reasignarte.'), { statusCode: 409 });
    }

    // Convertir coordenadas a número (pueden llegar como string desde JSON del body)
    const lat = latitud  != null ? parseFloat(latitud)  : null;
    const lon = longitud != null ? parseFloat(longitud) : null;

    // Validar geofence considerando también la precisión de la lectura.
    // La tablet es un equipo fijo en la instalación: sin coordenadas no hay nada que validar.
    const hayCoordenadas = lat != null && lon != null && !isNaN(lat) && !isNaN(lon);
    let gps;
    // Sin lectura de ubicación el marcaje no es efectivo (solo la tablet fija de la instalación no la necesita).
    if (!hayCoordenadas && metodoReal !== 'tablet') {
      throw Object.assign(
        new Error('No se pudo obtener tu ubicación. El marcaje no fue efectivo. Márcalo desde un celular con GPS, en la instalación.'),
        { statusCode: 400 },
      );
    }
    if (!hayCoordenadas && metodoReal === 'tablet') {
      gps = { resultado: 'tablet', permitido: true, distanciaMetros: null, precisionMetros: null, mensaje: 'Marcaje desde la tablet de la instalación.' };
    } else {
      gps = geovalidacion.clasificarMarcaje(
        hayCoordenadas ? lat : null,
        hayCoordenadas ? lon : null,
        parseFloat(turno.instalacion.latitud),
        parseFloat(turno.instalacion.longitud),
        turno.instalacion.radio_geofence_m,
        precision_m,
      );
      // Margen de error sobre el máximo: el marcaje no es efectivo, sin pasar a revisión del supervisor.
      if (gps.resultado === 'imprecisa') throw Object.assign(new Error(gps.mensaje), { statusCode: 400 });
      if (!gps.permitido) {
        // Con la política de dispositivos activa existe la revisión del supervisor: el marcaje fuera de
        // rango queda registrado como pendiente de autorización (flujo del informe). Sin ella se rechaza.
        if (!habilitada()) throw Object.assign(new Error(gps.mensaje), { statusCode: 400 });
        // Solo pasa a revisión si está cerca: lejos de la instalación (aun descontando el error de la
        // lectura) se rechaza, porque no es un GPS impreciso sino alguien que no está en el lugar.
        const limite = Math.max(DISTANCIA_MAX_REVISION_M, turno.instalacion.radio_geofence_m || 0);
        if (gps.distanciaMetros - (gps.precisionMetros ?? 0) > limite) {
          throw Object.assign(new Error(gps.mensaje), { statusCode: 400 });
        }
        gps = {
          ...gps,
          resultado: 'por_revisar',
          permitido: true,
          mensaje: `Estás a ${gps.distanciaMetros} m de la instalación (máximo permitido: ${turno.instalacion.radio_geofence_m} m). `
            + 'Tu marcaje quedó pendiente de autorización del supervisor.',
        };
      }
    }

    const { inicio: inicioTurno } = intervaloTurno(turno);
    const diffMin = Math.floor((ahora - inicioTurno) / 60000);
    const minutosRetraso = Math.max(0, diffMin);
    const estado = minutosRetraso > toleranciaInstalacion(turno.instalacion) ? 'tardio' : 'normal';

    const esFallback = esFallbackOverride !== null
      ? esFallbackOverride
      : metodoReal === 'fallback_telefono';

    const asistencia = await db.asistencia.create({
      data: {
        usuario_id,
        turno_id: turno.id,
        instalacion_id,
        hora_entrada: ahora,
        metodo_entrada: metodoReal,
        estado,
        minutos_retraso: minutosRetraso,
        latitud_entrada:  lat,
        longitud_entrada: lon,
        es_fallback: esFallback,
        ...(equipo ? { dispositivo_id: equipo.id } : {}),
        dispositivo_usado: politica
          ? (equipo ? (desdeTablet ? 'tablet' : 'mobil_empresa') : null)
          : dispositivo || (metodo === 'fallback_telefono' ? 'mobil_empresa' : 'tablet'),
        verificacion_gps: gps.resultado,
        distancia_entrada_m: gps.distanciaMetros,
        precision_entrada_m: gps.precisionMetros,
      },
    });

    return { asistencia, ahora, estado, esFallback, lat, lon, gps, turno };
  }, { isolationLevel: 'ReadCommitted' });
  const { asistencia, ahora, estado, esFallback, lat, lon, gps, turno: turnoEntrada } = resultado;
  if (!ahora) return asistencia; // Reintento idempotente, sin repetir notificaciones.

  // Libro de novedades: cierra la "sin marcar" abierta y deja el registro de la entrada (no bloquea el marcaje).
  await novedadesAutomaticas.alMarcarEntrada({ turno: turnoEntrada, asistencia, estado, gps })
    .catch((e) => console.warn('[Asistencia] No se pudo registrar la novedad automática de entrada:', e.message));

  // Emitir evento WebSocket (no crítico — no bloquea el registro si falla)
  try {
    const io = getSocketIO();
    io.to(`instalacion:${instalacion_id}`).emit('guardia:entrada', {
      guardia: usuario_id,
      instalacion: instalacion_id,
      hora: ahora,
      estado,
      es_fallback: esFallback,
    });
    // Alerta al supervisor si fue entrada fallback
    if (esFallback) {
      io.to(`instalacion:${instalacion_id}`).emit('guardia:entrada_fallback', {
        guardia: usuario_id,
        instalacion: instalacion_id,
        hora: ahora,
        mensaje: 'El guardia marcó entrada desde dispositivo móvil (fallback)',
      });
    }
    if (estado === 'tardio') {
      io.to(`instalacion:${instalacion_id}`).emit('guardia:atraso', {
        guardia: usuario_id,
        instalacion: instalacion_id,
        minutos_retraso: asistencia.minutos_retraso,
      });
    }
    // Marcaje sin verificar: el supervisor de la instalación debe revisarlo
    if (gps.resultado === 'por_revisar' || gps.resultado === 'sin_ubicacion') {
      io.to(`instalacion:${instalacion_id}`).emit('guardia:marcaje_por_revisar', {
        guardia: usuario_id,
        instalacion: instalacion_id,
        hora: ahora,
        verificacion: gps.resultado,
        mensaje: gps.mensaje,
      });
    }
    // Publicar ubicación GPS del guardia para el mapa del admin (solo si hay coords)
    if (lat != null && lon != null && !isNaN(lat) && !isNaN(lon)) {
      io.to([salaInstalacion(instalacion_id), salaAdmin(empresaActual()), salaCentral(empresaActual())]).emit('guardia:ubicacion', {
        guardia_id: usuario_id,
        instalacion_id,
        latitud: lat,
        longitud: lon,
        hora: ahora,
        estado,
      });
    }
    // Notificar al panel admin global
    io.to([salaAdmin(empresaActual()), salaCentral(empresaActual())]).emit('admin:dashboard_update', { entity: 'asistencia' });
  } catch (_) {
    // Socket.IO no disponible — el registro se guarda igual
  }

  // El mensaje explica al guardia cómo quedó su marcaje (no se guarda en la base)
  return { ...asistencia, mensaje_gps: gps.mensaje };
};

// Regla de negocio (RF-05/06): un turno no se cierra sin un reporte asociado.
// El reporte es una novedad del turno; "Sin novedad" también cuenta.
// Se aplica igual a la salida manual y a las salidas sincronizadas offline.
const exigirReporteTurno = async (turnoId, db = prisma) => {
  const reportes = await db.novedad.count({ where: {
    turno_id: turnoId,
    // Lo que escribe el sistema (sin marcar, entrada, salida…) nunca vale como reporte del guardia.
    tipo: { notIn: habilitada() ? [...new Set([...TIPOS_SIN_REPORTE_CIERRE, ...TIPOS_AUTOMATICOS])] : TIPOS_AUTOMATICOS },
  } });
  if (reportes === 0) {
    throw Object.assign(
      new Error('Antes de marcar la salida debes dejar el reporte del turno (una novedad o «Sin novedad»).'),
      { statusCode: 409 },
    );
  }
};

const registrarSalida = async (data, user) => {
  const { asistencia_id, metodo, precision_m } = data;

  if (Number(precision_m) > geovalidacion.PRECISION_MAX_UTIL_M) {
    throw Object.assign(new Error(
      `Tu ubicación es demasiado imprecisa (error de ±${Math.round(Number(precision_m))} m; máximo ${geovalidacion.PRECISION_MAX_UTIL_M} m). `
      + 'El marcaje no fue efectivo. Márcalo desde un celular con GPS, en la instalación.',
    ), { statusCode: 400 });
  }

  const asistencia = await prisma.asistencia.findUniqueOrThrow({ where: { id: asistencia_id }, include: { turno: true } });

  // Un guardia solo puede cerrar su propia asistencia (el administrador, cualquiera)
  if (user?.rol !== ROLES.ADMINISTRADOR && asistencia.usuario_id !== user?.id) {
    throw Object.assign(new Error('No puedes registrar la salida de otro guardia'), { statusCode: 403 });
  }
  if (asistencia.hora_salida) {
    const detalle = asistencia.metodo_salida === METODO_CIERRE_AUTOMATICO ? ' (cerrada automáticamente)' : '';
    throw Object.assign(new Error(`Esta asistencia ya tiene salida registrada${detalle}`), { statusCode: 409 });
  }

  await exigirReporteTurno(asistencia.turno_id);

  const ahora = new Date();
  const horasTrabajadas = (ahora - new Date(asistencia.hora_entrada)) / 3600000;

  // Calcular horas extra
  const { fin: finTurno } = intervaloTurno(asistencia.turno);
  const horasExtra = Math.max(0, (ahora - finTurno) / 3600000);

  const actualizada = await prisma.asistencia.update({
    where: { id: asistencia_id },
    data: {
      hora_salida: ahora,
      metodo_salida: metodo,
      horas_trabajadas: parseFloat(horasTrabajadas.toFixed(2)),
      horas_extra: parseFloat(horasExtra.toFixed(2)),
    },
  });

  await novedadesAutomaticas.alMarcarSalida({ turno: asistencia.turno, horaSalida: ahora, horasTrabajadas })
    .catch((e) => console.warn('[Asistencia] No se pudo registrar la novedad automática de salida:', e.message));

  // Notificar al panel admin global
  try {
    getSocketIO().to([salaAdmin(empresaActual()), salaCentral(empresaActual())]).emit('admin:dashboard_update', { entity: 'asistencia' });
  } catch (_) {}

  return actualizada;
};

const obtenerHoy = async (instalacionId) => {
  const { fecha } = ahoraChile();
  const hoy = instanteChile(fecha, '00:00');
  const manana = instanteChile(sumarDias(fecha, 1), '00:00');

  return prisma.asistencia.findMany({
    where: {
      instalacion_id: instalacionId,
      created_at: { gte: hoy, lt: manana },
    },
    include: {
      usuario: { select: { id: true, nombre: true, rut: true } },
      turno: { select: { hora_inicio: true, hora_fin: true, tipo_turno: true } },
      ...(habilitada() ? { dispositivo: { select: { nombre: true, instalacion_id: true } } } : {}),
    },
    orderBy: { hora_entrada: 'desc' },
  });
};

const obtenerHistorial = async (usuarioId, query, { instalacionIds } = {}) => {
  const { fecha_inicio, fecha_fin, page = 1, limit = 20 } = query;
  const where = { usuario_id: usuarioId };
  // Alcance del supervisor: solo asistencias en sus instalaciones (lista vacía = nada).
  if (Array.isArray(instalacionIds)) where.instalacion_id = { in: instalacionIds };

  if (fecha_inicio || fecha_fin) {
    where.created_at = {};
    if (fecha_inicio) where.created_at.gte = inicioDiaChile(fecha_inicio);
    if (fecha_fin) where.created_at.lte = finDiaChile(fecha_fin);
  }

  const [data, total] = await Promise.all([
    prisma.asistencia.findMany({
      where,
      include: {
        instalacion: { select: { nombre: true } }, turno: { select: { hora_inicio: true, hora_fin: true } },
        ...(habilitada() ? { dispositivo: { select: { nombre: true, instalacion_id: true } } } : {}),
      },
      orderBy: { created_at: 'desc' },
      skip: (+page - 1) * +limit,
      take: +limit,
    }),
    prisma.asistencia.count({ where }),
  ]);

  return { data, total, page: +page, totalPages: Math.ceil(total / +limit) };
};

// Antes de responder se cierran las entradas olvidadas (ver cerrarVencidas),
// para que el guardia vea su turno actual y no uno ya terminado.
const obtenerEstadoActual = async (usuarioId) => {
  const ahora = new Date();
  const { vigentes: abiertas, cerradas } = await cerrarVencidas(prisma, await buscarAbiertas(prisma, usuarioId), ahora);
  advertirDuplicadas(abiertas);
  const cerradas_automaticamente = cerradas.map(resumenCierre);
  const abierta = [...abiertas].sort((a, b) =>
    Number(turnoVigente(b.turno, ahora)) - Number(turnoVigente(a.turno, ahora))
    || ordenarTurnos(a.turno, b.turno))[0];
  if (abierta) {
    return {
      activo: true,
      asistencia_id: abierta.id,
      hora_entrada: abierta.hora_entrada,
      estado: abierta.estado,
      minutos_retraso: abierta.minutos_retraso,
      ...(habilitada() ? { verificacion_gps: abierta.verificacion_gps, revision_estado: abierta.revision_estado, comentario_revision: abierta.comentario_revision, comentario_guardia: abierta.comentario_guardia } : {}),
      turno_id: abierta.turno_id,
      instalacion_id: abierta.instalacion_id,
      turno: abierta.turno,
      instalacion: abierta.turno.instalacion,
      cerradas_automaticamente,
    };
  }
  const turnos = await buscarTurnos(prisma, usuarioId, ahora);
  const hoy = ahoraChile(ahora).fecha;
  const turno = seleccionarVigente(turnos, [], ahora) || turnos
    .filter((t) => new Date(t.fecha).toISOString().slice(0, 10) === hoy && intervaloTurno(t).inicio > ahora)
    .sort(ordenarTurnos)[0] || null;
  return { activo: false, turno, instalacion: turno?.instalacion || null, cerradas_automaticamente };
};

const MAX_REGISTROS_SYNC = 200;
// Solo estos campos se aceptan del cliente; usuario_id e instalacion_id salen del servidor.
const CAMPOS_SYNC = [
  'turno_id', 'hora_entrada', 'hora_salida', 'metodo_entrada', 'metodo_salida', 'estado',
  'minutos_retraso', 'latitud_entrada', 'longitud_entrada', 'es_fallback', 'dispositivo_usado',
];

const sincronizarBatch = async (registros, user) => {
  if (!user?.id) throw Object.assign(new Error('No autenticado'), { statusCode: 401 });
  if (!Array.isArray(registros) || registros.length === 0 || registros.length > MAX_REGISTROS_SYNC) {
    throw Object.assign(new Error(`registros debe ser una lista de 1 a ${MAX_REGISTROS_SYNC} elementos`), { statusCode: 400 });
  }
  const resultados = [];
  for (const crudo of registros) {
    try {
      if (!crudo || typeof crudo !== 'object' || typeof crudo.turno_id !== 'string') {
        throw Object.assign(new Error('Registro inválido'), { statusCode: 400 });
      }
      // El turno debe ser del propio usuario: de ahí salen el dueño y la instalación.
      const turno = await prisma.turno.findUnique({ where: { id: crudo.turno_id } });
      if (!turno || turno.usuario_id !== user.id) {
        throw Object.assign(new Error('El turno no pertenece al usuario'), { statusCode: 403 });
      }
      const registro = { usuario_id: user.id, instalacion_id: turno.instalacion_id };
      for (const campo of CAMPOS_SYNC) if (crudo[campo] !== undefined) registro[campo] = crudo[campo];
      for (const campo of ['hora_entrada', 'hora_salida']) {
        if (registro[campo] != null) {
          registro[campo] = new Date(registro[campo]);
          if (Number.isNaN(registro[campo].getTime())) throw Object.assign(new Error(`${campo} inválida`), { statusCode: 400 });
        }
      }
      if (!registro.hora_entrada) throw Object.assign(new Error('hora_entrada es obligatoria'), { statusCode: 400 });
      if (registro.hora_salida != null) {
        if (registro.hora_salida <= registro.hora_entrada) {
          throw Object.assign(new Error('hora_salida debe ser posterior a hora_entrada'), { statusCode: 400 });
        }
        // Una salida sincronizada pasa por la misma regla de cierre que la manual (RF-05/06).
        await exigirReporteTurno(turno.id);
      }
      if (registro.estado !== undefined && !['normal', 'tardio'].includes(registro.estado)) throw Object.assign(new Error('estado inválido'), { statusCode: 400 });
      if (registro.metodo_entrada !== undefined && !['totem', 'fallback_telefono'].includes(registro.metodo_entrada)) throw Object.assign(new Error('metodo_entrada inválido'), { statusCode: 400 });
      // Un registro sincronizado no pasó la validación de geocerca del servidor: queda para revisión.
      registro.verificacion_gps = 'por_revisar';
      if (habilitada()) {
        registro.dispositivo_id = user.equipoCorporativo?.id ?? null;
        registro.dispositivo_usado = null; // El dispositivo sincronizador no acredita el hardware original.
      }
      // La sincronización también puede abrir entradas: respeta el mismo bloqueo.
      const result = await prisma.$transaction(async (db) => {
        await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${registro.usuario_id}))`;
        if (registro.hora_salida == null) {
          const { vigentes: abiertas } = await cerrarVencidas(db, await buscarAbiertas(db, registro.usuario_id), new Date());
          if (abiertas.some((a) => a.turno_id !== registro.turno_id)) {
            throw Object.assign(new Error('Ya tienes una entrada abierta en otro turno; marca salida antes de sincronizar otra entrada'), { statusCode: 409 });
          }
          if (abiertas.length) return abiertas[0];
        }
        // Idempotencia: reintentar el mismo registro (mismo turno y misma entrada) no lo duplica.
        const repetido = await db.asistencia.findFirst({
          where: { usuario_id: registro.usuario_id, turno_id: registro.turno_id, hora_entrada: registro.hora_entrada },
          select: { id: true },
        });
        if (repetido) return repetido;
        return db.asistencia.create({ data: registro });
      }, { isolationLevel: 'ReadCommitted' });
      resultados.push({ success: true, id: result.id });
    } catch (error) {
      // Solo se devuelven mensajes de validación propios; los errores internos (Prisma, etc.) no se exponen.
      resultados.push({ success: false, error: error.statusCode ? error.message : 'No se pudo sincronizar este registro' });
    }
  }
  return resultados;
};

module.exports = {
  GRACIA_CIERRE_HORAS,
  METODO_CIERRE_AUTOMATICO,
  registrarEntrada,
  registrarEntradaTablet,
  registrarEntradaFallback,
  registrarSalida,
  obtenerHoy,
  obtenerHistorial,
  obtenerEstadoActual,
  sincronizarBatch,
};
