const { prisma } = require('../config/database');
const { salaAdmin, salaCentral } = require('../constants/salas');
const { empresaActual } = require('../config/tenant');
const { getSocketIO } = require('../socket/socketManager');
const { ROLES } = require('../constants/roles');
const { ESTADO_TURNO } = require('../constants/estados');
const { resolverInstalacionesSupervisor, exigirAlcanceInstalacion } = require('./supervisor.helper');

const { ahoraChile, aFechaDB, sumarDias, intervaloTurno, seSolapan } = require('../utils/fechaChile');

const CAMPOS_EDITABLES = ['usuario_id', 'instalacion_id', 'fecha', 'hora_inicio', 'hora_fin'];
const HORA_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// Busca un turno no cancelado del guardia que se solape con el horario indicado.
// `excluirId` permite ignorar el propio turno al editar.
const buscarConflicto = async ({ usuario_id, fecha, hora_inicio, hora_fin, excluirId }) => {
  const dia = new Date(fecha).toISOString().slice(0, 10);
  const intervalo = intervaloTurno({ fecha, hora_inicio, hora_fin });
  const candidatos = await prisma.turno.findMany({
    where: {
      usuario_id,
      fecha: { gte: aFechaDB(sumarDias(dia, -1)), lte: aFechaDB(sumarDias(dia, 1)) },
      estado: { not: 'cancelado' },
      ...(excluirId && { id: { not: excluirId } }),
    },
    include: { instalacion: { select: { nombre: true } } },
    orderBy: [{ fecha: 'asc' }, { hora_inicio: 'asc' }],
  });
  return candidatos.find((t) => seSolapan(intervalo, intervaloTurno(t)));
};

const mensajeConflicto = (t) => `Conflicto con turno ${t.id}: ${new Date(t.fecha).toISOString().slice(0, 10)} ${t.hora_inicio}–${t.hora_fin} en ${t.instalacion?.nombre || t.instalacion_id}`;

const listar = async (query, user) => {
  const where = {};
  if (query.fecha) where.fecha = new Date(query.fecha);
  else if (query.desde || query.hasta) {
    where.fecha = {
      ...(query.desde && { gte: new Date(query.desde) }),
      ...(query.hasta && { lte: new Date(query.hasta) }),
    };
  }
  if (query.instalacion_id) where.instalacion_id = query.instalacion_id;
  if (query.usuario_id) where.usuario_id = query.usuario_id;

  // GGSS solo ve sus propios turnos
  if ([ROLES.GGSS].includes(user.rol)) {
    where.usuario_id = user.id;
  }

  // Supervisor solo ve turnos de las instalaciones bajo su gestión
  if (user.rol === ROLES.SUPERVISOR) {
    const permitidas = await resolverInstalacionesSupervisor(user);
    where.instalacion_id = where.instalacion_id
      ? (permitidas.includes(where.instalacion_id) ? where.instalacion_id : { in: [] })
      : { in: permitidas };
  }

  return prisma.turno.findMany({
    where,
    include: {
      usuario: { select: { id: true, nombre: true, rut: true } },
      instalacion: { select: { id: true, nombre: true } },
    },
    orderBy: { fecha: 'asc' },
  });
};

const obtenerPorId = async (id, user) => {
  const turno = await prisma.turno.findUniqueOrThrow({
    where: { id },
    include: {
      usuario: { select: { id: true, nombre: true, rut: true } },
      instalacion: { select: { id: true, nombre: true, direccion: true } },
    },
  });
  // Un guardia solo lee sus propios turnos; el supervisor, los de sus instalaciones.
  if (user && [ROLES.GGSS].includes(user.rol) && turno.usuario_id !== user.id) {
    throw Object.assign(new Error('No tienes acceso a este turno'), { statusCode: 403 });
  }
  await exigirAlcanceInstalacion(user, turno.instalacion_id);
  return turno;
};

// Los guardias solo se programan en recintos operativos activos: el centro operativo es de la central de monitoreo.
const exigirInstalacionAsignable = async (instalacion_id) => {
  const inst = await prisma.instalacion.findUnique({ where: { id: instalacion_id }, select: { estado: true, tipo_recinto: true } });
  if (!inst) throw Object.assign(new Error('La instalación no existe.'), { statusCode: 404 });
  if (inst.tipo_recinto === 'Centro operativo') {
    throw Object.assign(new Error('El centro operativo es exclusivo del operador central: no se le asignan guardias.'), { statusCode: 400 });
  }
  if (inst.estado !== 'activo') {
    throw Object.assign(new Error('La instalación está inactiva: actívala antes de programar turnos.'), { statusCode: 400 });
  }
};

const crear = async (data, creadoPor, user) => {
  await exigirAlcanceInstalacion(user, data.instalacion_id);
  await exigirInstalacionAsignable(data.instalacion_id);
  // Validar conflictos antes de crear
  const conflicto = data.usuario_id ? await buscarConflicto(data) : null;

  if (conflicto) {
    throw Object.assign(new Error(mensajeConflicto(conflicto)), { statusCode: 409 });
  }

  const turno = await prisma.turno.create({
    data: { ...data, fecha: new Date(data.fecha), creado_por: creadoPor },
  });

  try { getSocketIO().to([salaAdmin(empresaActual()), salaCentral(empresaActual())]).emit('admin:dashboard_update', { entity: 'turno' }); } catch (_) {}

  return turno;
};

const crearLote = async (turnos, creadoPor) => {
  const resultados = [];
  for (const turno of turnos) {
    try {
      const creado = await crear(turno, creadoPor);
      resultados.push({ success: true, turno: creado });
    } catch (error) {
      resultados.push({ success: false, error: error.message, datos: turno });
    }
  }
  return resultados;
};

const editar = async (id, data, user) => {
  const actual = await prisma.turno.findUniqueOrThrow({ where: { id } });
  await exigirAlcanceInstalacion(user, actual.instalacion_id);

  if (actual.estado !== 'programado') {
    throw Object.assign(new Error('Solo se pueden editar turnos en estado programado'), { statusCode: 409 });
  }

  // Solo se aceptan campos de planificación; el resto del body se ignora
  const cambios = {};
  for (const campo of CAMPOS_EDITABLES) {
    if (data[campo] !== undefined && data[campo] !== '') cambios[campo] = data[campo];
  }
  for (const campo of ['hora_inicio', 'hora_fin']) {
    if (cambios[campo] && !HORA_REGEX.test(cambios[campo])) {
      throw Object.assign(new Error(`Formato de hora inválido en ${campo} (HH:MM)`), { statusCode: 400 });
    }
  }

  if (user.rol === ROLES.SUPERVISOR) {
    const permitidas = await resolverInstalacionesSupervisor(user);
    const destino = cambios.instalacion_id ?? actual.instalacion_id;
    if (!permitidas.includes(actual.instalacion_id) || !permitidas.includes(destino)) {
      throw Object.assign(new Error('No tienes acceso a la instalación de este turno'), { statusCode: 403 });
    }
  }

  const final = { ...actual, ...cambios };
  const conflicto = await buscarConflicto({ ...final, excluirId: id });
  if (conflicto) {
    throw Object.assign(new Error(mensajeConflicto(conflicto)), { statusCode: 409 });
  }

  if (cambios.fecha) cambios.fecha = new Date(cambios.fecha);
  // Mantener coherente el tipo nocturno/normal si cambian las horas (los turnos extra no se tocan)
  if ((cambios.hora_inicio || cambios.hora_fin) && actual.tipo_turno !== 'extra') {
    cambios.tipo_turno = final.hora_fin < final.hora_inicio ? 'nocturno' : 'normal';
  }

  const turno = await prisma.turno.update({
    where: { id },
    data: cambios,
    include: {
      usuario: { select: { id: true, nombre: true, rut: true } },
      instalacion: { select: { id: true, nombre: true } },
    },
  });

  try { getSocketIO().to([salaAdmin(empresaActual()), salaCentral(empresaActual())]).emit('admin:dashboard_update', { entity: 'turno' }); } catch (_) {}

  return { turno, anterior: actual, cambios };
};

const cancelar = async (id, motivo, user) => {
  if (!motivo) {
    throw Object.assign(new Error('El motivo de cancelación es obligatorio'), { statusCode: 400 });
  }
  const actual = await prisma.turno.findUniqueOrThrow({ where: { id } });
  await exigirAlcanceInstalacion(user, actual.instalacion_id);
  return prisma.turno.update({
    where: { id },
    data: { estado: 'cancelado', motivo_cancelacion: motivo },
  });
};

const verificarConflictos = async (query, db = prisma) => {
  const { usuario_id, fecha, hora_inicio, hora_fin, excluirId } = query;
  const dia = new Date(fecha).toISOString().slice(0, 10);
  const candidatos = await db.turno.findMany({
    where: {
      usuario_id,
      fecha: hora_inicio && hora_fin
        ? { gte: aFechaDB(sumarDias(dia, -1)), lte: aFechaDB(sumarDias(dia, 1)) } : new Date(fecha),
      estado: { not: 'cancelado' },
      ...(excluirId && { id: { not: excluirId } }),
    },
    include: { instalacion: { select: { nombre: true } } },
  });
  return hora_inicio && hora_fin
    ? candidatos.filter(t => seSolapan(intervaloTurno(query), intervaloTurno(t))) : candidatos;
};

// Consulta expuesta por la API: un supervisor solo ve el detalle de los turnos de sus
// instalaciones; los demás se informan como conflicto sin revelar instalación ni horario.
const verificarConflictosPara = async (query, user) => {
  const conflictos = await verificarConflictos(query);
  if (user?.rol !== ROLES.SUPERVISOR) return conflictos;
  const permitidas = new Set(await resolverInstalacionesSupervisor(user));
  return conflictos.map((t) => (permitidas.has(t.instalacion_id) ? t : { fuera_de_alcance: true }));
};

// Turnos futuros cuya instalación fue desactivada: el supervisor debe reasignarlos.
const porReasignar = async (user) => {
  const where = {
    estado: 'programado',
    fecha: { gte: new Date(new Date().toISOString().slice(0, 10)) },
    instalacion: { estado: 'inactivo' },
  };
  if (user?.rol === ROLES.SUPERVISOR) where.instalacion_id = { in: await resolverInstalacionesSupervisor(user) };
  return prisma.turno.findMany({
    where,
    include: { usuario: { select: { id: true, nombre: true } }, instalacion: { select: { id: true, nombre: true } } },
    orderBy: [{ fecha: 'asc' }, { hora_inicio: 'asc' }],
    take: 200,
  });
};

// «En pauta» = tiene turnos programados de hoy en adelante; sin ellos el guardia está «libre».
const tienePautaVigente = async (usuarioId, db = prisma) => {
  const n = await db.turno.count({ where: { usuario_id: usuarioId, estado: ESTADO_TURNO.PROGRAMADO, fecha: { gte: aFechaDB(ahoraChile().fecha) } } });
  return n > 0;
};

// La pauta se proyecta por 6 meses: 23 ciclos de 8 días (4 de trabajo y 4 de descanso) = 184 días y 92 turnos.
const CICLOS_PAUTA = 23;
const DIAS_PAUTA = CICLOS_PAUTA * 8;

const crearPauta4x4 = async (data, creadoPor) => {
  const { usuario_id, instalacion_id, fecha_inicio, hora_inicio, hora_fin, reemplazar = false } = data;

  await exigirInstalacionAsignable(instalacion_id);

  // Si la pauta es en otra instalación que la asignada, la asignación del guardia pasa a la nueva (misma transacción).
  const guardia = await prisma.usuario.findUnique({ where: { id: usuario_id }, select: { instalacion_asignada_id: true } });
  const cambiaInstalacion = guardia?.instalacion_asignada_id !== instalacion_id;

  const inicio = aFechaDB(fecha_inicio);

  // Detectar si es turno nocturno (hora_fin < hora_inicio → termina al día siguiente)
  const esNocturno = hora_fin < hora_inicio;

  // Fechas de trabajo: 4 días de trabajo por cada ciclo de 8 días
  const fechasTrabajo = [];
  for (let i = 0; i < DIAS_PAUTA; i++) {
    const diaEnCiclo = (i % 8) + 1; // 1-8
    if (diaEnCiclo > 4) continue;   // días 5-8 son descanso
    fechasTrabajo.push(new Date(Date.UTC(
      inicio.getUTCFullYear(),
      inicio.getUTCMonth(),
      inicio.getUTCDate() + i,
      0, 0, 0,
    )));
  }

  // Si reemplazar=true, eliminar la pauta anterior del usuario (ver abajo) antes de crear los nuevos.
  let borrarAnteriores = null;
  if (reemplazar) {
    const fechaFinPauta = new Date(Date.UTC(
      inicio.getUTCFullYear(),
      inicio.getUTCMonth(),
      inicio.getUTCDate() + DIAS_PAUTA - 1,
      23, 59, 59,
    ));
    // El borrado va en la misma transacción que la creación (más abajo):
    // si la inserción falla, los turnos anteriores no se pierden.
    // La pauta nueva reemplaza a la anterior completa: además del rango de la pauta nueva se borran
    // todos los turnos programados que el guardia tenga de hoy en adelante (en cualquier instalación),
    // para que no queden turnos sueltos de la pauta vieja mezclados con la nueva.
    const hoy = aFechaDB(ahoraChile().fecha);
    borrarAnteriores = prisma.turno.deleteMany({
      where: {
        usuario_id,
        // Un turno con marcaje registrado es historial de asistencia: no se borra.
        asistencias: { none: {} },
        OR: [
          { fecha: { gte: inicio, lte: fechaFinPauta }, estado: { not: 'cancelado' } },
          { fecha: { gte: hoy }, estado: ESTADO_TURNO.PROGRAMADO },
        ],
      },
    });
  }

  const turnosACrear = [];
  const omitidos = [];

  // Con reemplazo, los días que conservan un turno con marcaje no se vuelven a programar (evita dos turnos el mismo día).
  const diasConMarcaje = new Set();
  if (reemplazar) {
    const conMarcaje = await prisma.turno.findMany({
      where: { usuario_id, fecha: { gte: inicio, lte: new Date(Date.UTC(inicio.getUTCFullYear(), inicio.getUTCMonth(), inicio.getUTCDate() + DIAS_PAUTA - 1, 23, 59, 59)) },
        estado: { not: 'cancelado' }, asistencias: { some: {} } },
      select: { fecha: true },
    });
    for (const t of conMarcaje || []) diasConMarcaje.add(t.fecha.toISOString().split('T')[0]);
  }

  for (const fecha of fechasTrabajo) {
    if (diasConMarcaje.has(fecha.toISOString().split('T')[0])) {
      omitidos.push({ fecha: fecha.toISOString().split('T')[0], motivo: 'Ya tiene un turno con marcaje registrado ese día' });
      continue;
    }
    if (!reemplazar) {
      const conflicto = await buscarConflicto({ usuario_id, fecha, hora_inicio, hora_fin });

      if (conflicto) {
        omitidos.push({
          fecha: fecha.toISOString().split('T')[0],
          motivo: mensajeConflicto(conflicto),
        });
        continue;
      }
    }

    turnosACrear.push({
      usuario_id,
      instalacion_id,
      fecha,
      hora_inicio,
      hora_fin,
      tipo_turno: esNocturno ? 'nocturno' : 'normal',
      estado: 'programado',
      creado_por: creadoPor,
    });
  }

  if (turnosACrear.length === 0) {
    return {
      creados: 0,
      omitidos: omitidos.length,
      detalles_omitidos: omitidos,
      turnos: [],
      advertencia: 'No se creó ningún turno. Todos los días presentaron conflictos. Usa "Reemplazar" para sobrescribir.',
    };
  }

  // Borrado (si se reemplaza) e inserción en una única transacción atómica
  const operaciones = turnosACrear.map((turno) => prisma.turno.create({ data: turno }));
  const previas = [
    ...(borrarAnteriores ? [borrarAnteriores] : []),
    ...(cambiaInstalacion ? [prisma.usuario.update({ where: { id: usuario_id }, data: { instalacion_asignada_id: instalacion_id } })] : []),
  ];
  const resultado = await prisma.$transaction([...previas, ...operaciones]);
  const creados = resultado.slice(previas.length);

  try { getSocketIO().to([salaAdmin(empresaActual()), salaCentral(empresaActual())]).emit('admin:dashboard_update', { entity: 'turno' }); } catch (_) {}

  return {
    creados: creados.length,
    omitidos: omitidos.length,
    detalles_omitidos: omitidos,
    turnos: creados,
    esNocturno,
  };
};

/**
 * Devuelve turnos disponibles (sin guardia asignado) en la instalación
 * asignada al GGSS libre, en los próximos 60 días.
 * Solo aplica cuando el GGSS libre tiene instalacion_asignada_id en su perfil.
 */
const listarDisponibles = async (user) => {
  const fechaHoy = ahoraChile().fecha;
  const hoy = aFechaDB(fechaHoy);
  const en60Dias = aFechaDB(sumarDias(fechaHoy, 60));

  // Obtener instalación asignada del guardia
  const { prisma: db } = require('../config/database');
  const guardia = await db.usuario.findUniqueOrThrow({
    where: { id: user.id },
    select: { instalacion_asignada_id: true },
  });

  if (!guardia.instalacion_asignada_id) {
    throw Object.assign(
      new Error('No tienes instalación asignada. Contacta a tu supervisor.'),
      { statusCode: 400 },
    );
  }

  // Turnos programados en esa instalación sin usuario asignado aún
  // o turnos de tipo "extra" que requieren cobertura
  return prisma.turno.findMany({
    where: {
      instalacion_id: guardia.instalacion_asignada_id,
      fecha: { gte: hoy, lte: en60Dias },
      estado: 'programado',
      tipo_turno: 'extra', // Turnos extra = disponibles para GGSS libre
    },
    include: {
      instalacion: { select: { id: true, nombre: true, direccion: true } },
    },
    orderBy: { fecha: 'asc' },
  });
};

module.exports = { listar, obtenerPorId, crear, crearLote, crearPauta4x4, editar, cancelar, verificarConflictos, verificarConflictosPara, porReasignar, listarDisponibles, tienePautaVigente };
