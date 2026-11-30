// Novedades que genera el propio sistema a partir de los marcajes (sin que el guardia las escriba).
//   · "Guardia sin marcar": incidencia (Pendientes). Se abre al vencer la tolerancia sin entrada y se
//     cierra sola cuando el guardia marca. Nunca se borra ni se reescribe: queda el historial completo.
//   · Entrada / entrada tardía / salida / cierre automático: registros de rutina (Libro de rondas).
// No cuentan como el "reporte del turno" que exige la salida (ver TIPOS_AUTOMATICOS).
const { prisma } = require('../config/database');
const { getSocketIO } = require('../socket/socketManager');
const { empresaActual } = require('../config/tenant');
const { salaInstalacion, salaAdmin, salaCentral } = require('../constants/salas');
const { ACCION_NOVEDAD } = require('../constants/accionesNovedad');
const { ESTADO_NOVEDAD } = require('../constants/estados');
const { AUSENCIAS } = require('../constants/solicitudes');
const { toleranciaInstalacion } = require('../constants/cobertura');
const { siguienteFolio } = require('../utils/folioNovedad');
const { ahoraChile, turnosDeHoy, intervaloTurno } = require('../utils/fechaChile');
const { evaluarUrgencia, TIPO_AUSENTE, TIPOS_AUTOMATICOS } = require('./priorizacion.service');

const TIPO = {
  AUSENTE: TIPO_AUSENTE,
  ENTRADA: 'Entrada registrada',
  TARDIA: 'Entrada tardía',
  SALIDA: 'Salida registrada',
  CIERRE: 'Cierre automático',
};
const ABIERTAS = [ESTADO_NOVEDAD.ABIERTA, ESTADO_NOVEDAD.EN_ATENCION, ESTADO_NOVEDAD.ESCALADA];
const COMENTARIO_ORIGEN = 'Generada automáticamente por el sistema';
const INTERVALO_REVISION_MS = 60 * 1000;

const hhmm = (d) => ahoraChile(new Date(d)).hora;

const crear = async (db, turno, tipo, descripcion, extra = {}) => {
  const numero = await siguienteFolio(db);
  const novedad = await db.novedad.create({ data: {
    numero, usuario_id: turno.usuario_id, instalacion_id: turno.instalacion_id, turno_id: turno.id,
    tipo, descripcion, urgencia: evaluarUrgencia(tipo), ...extra,
  } });
  await db.novedadHistorial.create({ data: {
    novedad_id: novedad.id, usuario_id: turno.usuario_id, accion: ACCION_NOVEDAD.CREAR,
    estado_anterior: null, estado_nuevo: ESTADO_NOVEDAD.ABIERTA, comentario: COMENTARIO_ORIGEN,
  } });
  return novedad;
};

const avisar = (turno, novedad) => {
  try {
    const io = getSocketIO();
    io.to(salaInstalacion(turno.instalacion_id)).emit('novedad:nueva', {
      id: novedad.id, numero: novedad.numero, tipo: novedad.tipo, urgencia: novedad.urgencia,
      automatica: true, instalacion_id: turno.instalacion_id, instalacion_nombre: turno.instalacion?.nombre,
      created_at: novedad.created_at,
    });
    io.to([salaAdmin(empresaActual()), salaCentral(empresaActual())]).emit('admin:dashboard_update', { entity: 'novedad' });
  } catch (_) { /* sin sockets el registro igual queda guardado */ }
};

// Avisa que cambió el libro de la instalación (entrada, salida, cierre): las pantallas abiertas recargan solas.
// Va con un pequeño retraso para que lo escrito ya esté confirmado cuando recarguen.
const avisarCambio = (turno) => {
  try {
    const io = getSocketIO();
    const sala = salaInstalacion(turno.instalacion_id);
    const empresa = empresaActual();
    setTimeout(() => {
      try {
        io.to([sala, salaCentral(empresa)]).emit('novedad:cambio', { instalacion_id: turno.instalacion_id, automatica: true });
        io.to([salaAdmin(empresa), salaCentral(empresa)]).emit('admin:dashboard_update', { entity: 'novedad' });
      } catch (_) { /* sin sockets el registro igual queda guardado */ }
    }, 400).unref();
  } catch (_) { /* sin sockets el registro igual queda guardado */ }
};

const yaExiste = (db, turnoId, tipo) => db.novedad.findFirst({ where: { turno_id: turnoId, tipo }, select: { id: true } });

/** El guardia marcó: cierra la "sin marcar" abierta (si la hay) y deja el registro de la entrada. */
const alMarcarEntrada = async ({ turno, asistencia, estado, gps }) => {
  const hora = hhmm(asistencia.hora_entrada);
  await prisma.$transaction(async (tx) => {
    const abiertas = await tx.novedad.findMany({ where: { turno_id: turno.id, tipo: TIPO.AUSENTE, estado: { in: ABIERTAS } } });
    for (const n of abiertas) {
      const comentario = `El guardia marcó su entrada a las ${hora}${asistencia.minutos_retraso > 0 ? ` (${asistencia.minutos_retraso} min de atraso)` : ''}.`;
      await tx.novedad.update({ where: { id: n.id }, data: {
        estado: ESTADO_NOVEDAD.RESUELTA, comentario_cierre: comentario, fecha_atencion: new Date(),
      } });
      await tx.novedadHistorial.create({ data: {
        novedad_id: n.id, usuario_id: turno.usuario_id, accion: ACCION_NOVEDAD.RESOLVER,
        estado_anterior: n.estado, estado_nuevo: ESTADO_NOVEDAD.RESUELTA, comentario,
      } });
    }
    const fuera = gps && (gps.resultado === 'por_revisar' || gps.resultado === 'sin_ubicacion');
    const sufijo = fuera ? ' · Fuera de la geocerca: queda pendiente de revisión del supervisor.' : '';
    if (estado === 'tardio') {
      await crear(tx, turno, TIPO.TARDIA, `Entrada a las ${hora} · ${asistencia.minutos_retraso} min de atraso.${sufijo}`, fuera ? { gps_dentro_rango: false } : {});
    } else {
      await crear(tx, turno, TIPO.ENTRADA, `Entrada a las ${hora}.${sufijo}`, fuera ? { gps_dentro_rango: false } : {});
    }
  });
  avisarCambio(turno);
};

const alMarcarSalida = async ({ turno, horaSalida, horasTrabajadas }) => {
  await prisma.$transaction((tx) => crear(tx, turno, TIPO.SALIDA, `Salida a las ${hhmm(horaSalida)} · ${horasTrabajadas.toFixed(1)} h trabajadas.`));
  avisarCambio(turno);
};

/** Entrada olvidada que el sistema cerró (db puede ser una transacción). Una sola vez por turno. */
const alCierreAutomatico = async (db, turno, horaSalida) => {
  if (await yaExiste(db, turno.id, TIPO.CIERRE)) return;
  await crear(db, turno, TIPO.CIERRE, `El guardia no marcó salida: el sistema cerró el turno a las ${hhmm(horaSalida)} (fin del turno).`);
  avisarCambio(turno);
};

const ultimaRevision = new Map();

/**
 * Detecta los turnos que ya comenzaron, pasó la tolerancia de la instalación y no tienen entrada, y abre
 * "Guardia sin marcar" (una sola vez por turno). Se ejecuta al consultar, con un mínimo de 1 min entre pasadas.
 */
const revisarAusencias = async (ahora = new Date()) => {
  const empresa = empresaActual();
  const previa = ultimaRevision.get(empresa) ?? 0;
  if (ahora.getTime() - previa < INTERVALO_REVISION_MS) return [];
  ultimaRevision.set(empresa, ahora.getTime());

  const ventana = turnosDeHoy(ahora);
  const dia = (d) => new Date(d).toISOString().slice(0, 10);
  const candidatos = (await prisma.turno.findMany({
    where: { ...ventana.where, estado: { not: 'cancelado' }, usuario_id: { not: null } },
    include: { instalacion: true, asistencias: { take: 1, select: { id: true } } },
  })).filter(ventana.incluir).filter((t) => {
    if (t.asistencias.length || t.instalacion?.estado === 'inactivo') return false;
    const { inicio, fin } = intervaloTurno(t);
    return ahora.getTime() >= inicio.getTime() + toleranciaInstalacion(t.instalacion) * 60000 && ahora < fin;
  });
  if (candidatos.length === 0) return [];

  const [ausencias, existentes] = await Promise.all([
    prisma.solicitud.findMany({
      where: { usuario_id: { in: [...new Set(candidatos.map((t) => t.usuario_id))] }, tipo: { in: Object.keys(AUSENCIAS) }, estado: 'aprobada' },
      select: { usuario_id: true, fecha_desde: true, fecha_hasta: true },
    }),
    prisma.novedad.findMany({ where: { turno_id: { in: candidatos.map((t) => t.id) }, tipo: TIPO.AUSENTE }, select: { turno_id: true } }),
  ]);
  const yaTienen = new Set(existentes.map((n) => n.turno_id));
  const conAusencia = (t) => ausencias.some((x) => x.usuario_id === t.usuario_id
    && dia(x.fecha_desde) <= dia(t.fecha) && dia(t.fecha) <= dia(x.fecha_hasta ?? x.fecha_desde));

  const creadas = [];
  for (const t of candidatos.filter((c) => !yaTienen.has(c.id) && !conAusencia(c))) {
    const novedad = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ausente:${t.id}`}))`;
      const [existe, entro] = await Promise.all([yaExiste(tx, t.id, TIPO.AUSENTE), tx.asistencia.findFirst({ where: { turno_id: t.id }, select: { id: true } })]);
      if (existe || entro) return null;
      return crear(tx, t, TIPO.AUSENTE, `El guardia no ha marcado su entrada: el turno comenzó a las ${t.hora_inicio} y ya pasaron ${toleranciaInstalacion(t.instalacion)} min de tolerancia.`);
    }, { isolationLevel: 'ReadCommitted' });
    if (novedad) { creadas.push(novedad); avisar(t, novedad); }
  }
  return creadas;
};

module.exports = { TIPO, TIPOS_AUTOMATICOS, alMarcarEntrada, alMarcarSalida, alCierreAutomatico, revisarAusencias, _reiniciar: () => ultimaRevision.clear() };
