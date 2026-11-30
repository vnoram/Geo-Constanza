const { habilitada } = require('./dispositivos.service');
const { prisma } = require('../config/database');
const { resolverInstalacionesSupervisor } = require('./supervisor.helper');
const { ROLES } = require('../constants/roles');
const { SOLO_INCIDENCIAS } = require('./priorizacion.service');
const { sinCobertura } = require('../utils/cobertura');
const { AUSENCIAS } = require('../constants/solicitudes');
const { ahoraChile, aFechaDB, instanteChile, turnosDeHoy, intervaloTurno } = require('../utils/fechaChile');

/**
 * Dashboard principal del día.
 * - supervisor: solo su(s) instalación(es) asignadas
 * - central: todas las instalaciones + KPIs globales
 * - admin: igual que central + métricas del mes
 */
const getDashboardHoy = async (user) => {
  // Resolver instalaciones visibles según rol
  let instalacionIds = undefined;
  if (user.rol === ROLES.SUPERVISOR) {
    instalacionIds = await resolverInstalacionesSupervisor(user);
  }
  // central y admin ven todo (instalacionIds = undefined → sin filtro)

  const whereInstalacion = instalacionIds ? { instalacion_id: { in: instalacionIds } } : {};

  // Turnos de hoy (hora Chile): los que comienzan hoy + nocturnos de ayer aún en curso
  const ventana = turnosDeHoy();
  const turnos = (await prisma.turno.findMany({
    where: {
      ...ventana.where,
      estado: { not: 'cancelado' },
      ...whereInstalacion,
    },
    include: {
      usuario: { select: { id: true, nombre: true, rol: true } },
      instalacion: { select: { id: true, nombre: true, tolerancia_atraso_minutos: true } },
      // La asistencia ya pertenece al turno: no filtrar por fecha, porque en un
      // turno nocturno la entrada se marca el día anterior
      asistencias: {
        orderBy: { hora_entrada: 'desc' },
        take: 1,
        ...(habilitada() ? { include: { dispositivo: { select: { nombre: true, instalacion_id: true } } } } : {}),
      },
    },
    orderBy: [{ fecha: 'asc' }, { hora_inicio: 'asc' }],
  })).filter(ventana.incluir);

  const ahora = new Date();

  // Vacaciones / ausencias de los guardias que tienen turno hoy (aprobadas o aún pendientes)
  const dia = (d) => new Date(d).toISOString().slice(0, 10);
  const usuariosTurno = [...new Set(turnos.map(t => t.usuario_id).filter(Boolean))];
  const solicitudesAusencia = usuariosTurno.length === 0 ? [] : await prisma.solicitud.findMany({
    where: { usuario_id: { in: usuariosTurno }, tipo: { in: Object.keys(AUSENCIAS) }, estado: { in: ['aprobada', 'pendiente'] } },
    select: { usuario_id: true, tipo: true, estado: true, fecha_desde: true, fecha_hasta: true },
  });
  const ausenciasDe = (t) => {
    const f = dia(t.fecha);
    return solicitudesAusencia.filter(s => s.usuario_id === t.usuario_id && dia(s.fecha_desde) <= f && f <= dia(s.fecha_hasta ?? s.fecha_desde));
  };

  const lista = turnos.map(t => {
    const asistencia = t.asistencias[0] || null;
    // Sin entrada: "por iniciar" mientras el turno no ha comenzado; "faltante" recién cuando ya empezó.
    let estadoActual = ahora < intervaloTurno(t).inicio ? 'por_iniciar' : 'faltante';
    const ausencias = ausenciasDe(t);
    const aprobada = ausencias.find(s => s.estado === 'aprobada');
    const pendiente = ausencias.find(s => s.estado === 'pendiente');
    if (asistencia) {
      estadoActual = asistencia.estado === 'tardio' ? 'tardio' : 'presente';
    } else if (aprobada) {
      estadoActual = 'ausencia';
    }
    return {
      turno_id: t.id,
      guardia: t.usuario?.nombre ?? 'Sin asignar',
      instalacion: t.instalacion.nombre,
      instalacion_id: t.instalacion.id,
      hora_inicio: t.hora_inicio,
      hora_fin: t.hora_fin,
      hora_entrada: asistencia?.hora_entrada || null,
      es_fallback: asistencia?.es_fallback || false,
      verificacion_gps: asistencia?.verificacion_gps || null,
      // La revisión del supervisor (aprobar/rechazar un marcaje por revisar) no depende de la política de equipos.
      asistencia_id: asistencia?.id ?? null,
      revision_estado: asistencia?.revision_estado ?? null, comentario_revision: asistencia?.comentario_revision ?? null,
      comentario_guardia: asistencia?.comentario_guardia ?? null,
      ...(habilitada() ? { dispositivo: asistencia?.dispositivo ?? null } : {}),
      distancia_entrada_m: asistencia?.distancia_entrada_m ?? null,
      precision_entrada_m: asistencia?.precision_entrada_m ?? null,
      estado: estadoActual,
      ausencia: estadoActual === 'ausencia' ? { tipo: aprobada.tipo, etiqueta: AUSENCIAS[aprobada.tipo] } : null,
      solicitud_pendiente: !asistencia && !aprobada && pendiente ? { tipo: pendiente.tipo, etiqueta: AUSENCIAS[pendiente.tipo] } : null,
      sin_cobertura: sinCobertura(t),
    };
  });

  const presentes = lista.filter(t => t.estado === 'presente').length;
  const tardios = lista.filter(t => t.estado === 'tardio').length;
  const faltantes = lista.filter(t => t.estado === 'faltante').length;
  const porIniciar = lista.filter(t => t.estado === 'por_iniciar').length;
  const conAusencia = lista.filter(t => t.estado === 'ausencia').length;
  const fallbacks = lista.filter(t => t.es_fallback).length;

  const sinCoberturaTotal = lista.filter(t => t.sin_cobertura).length;
  const base = { total: turnos.length, presentes, tardios, faltantes, porIniciar, conAusencia, fallbacks, lista, sinCobertura: sinCoberturaTotal };

  // ── KPIs para Supervisor (sus instalaciones asignadas) ─────────────────────
  if (user.rol === ROLES.SUPERVISOR && instalacionIds) {
    const whereNov = instalacionIds.length > 0
      ? { instalacion_id: { in: instalacionIds } }
      : { id: 'never-match' };

    const hace12h = new Date(Date.now() - 12 * 60 * 60 * 1000);
    const [novedadesAbiertas, novedadesEscaladas, novedadesPendientes, novedadesRecientes, instalacionesDetalle] = await Promise.all([
      prisma.novedad.count({ where: { ...whereNov, ...SOLO_INCIDENCIAS, estado: 'abierta'  } }),
      prisma.novedad.count({ where: { ...whereNov, ...SOLO_INCIDENCIAS, estado: 'escalada' } }),
      // Pendientes: todo lo que aún no se resuelve (abiertas, en atención y escaladas)
      prisma.novedad.count({ where: { ...whereNov, ...SOLO_INCIDENCIAS, estado: { not: 'resuelta' } } }),
      // Recientes: reportadas en las últimas 12 horas
      prisma.novedad.count({ where: { ...whereNov, ...SOLO_INCIDENCIAS, created_at: { gte: hace12h } } }),
      instalacionIds.length > 0
        ? prisma.instalacion.findMany({
            where: { id: { in: instalacionIds } },
            select: {
              id: true, nombre: true, nivel_criticidad: true, direccion: true,
              _count: { select: { novedades: { where: { ...SOLO_INCIDENCIAS, estado: { not: 'resuelta' } } } } },
            },
          })
        : [],
    ]);

    base.kpis = {
      novedadesAbiertas,
      novedadesEscaladas,
      novedadesPendientes,
      novedadesRecientes,
      instalacionesAsignadas: instalacionesDetalle.map((i) => ({
        id:               i.id,
        nombre:           i.nombre,
        criticidad:       i.nivel_criticidad,
        direccion:        i.direccion,
        novedadesActivas: i._count.novedades,
      })),
    };
  }

  // ── KPIs globales para Central y Admin ──────────────────────────────────────
  if ([ROLES.OPERADOR_CENTRAL, ROLES.ADMINISTRADOR].includes(user.rol)) {
    const [
      novedadesAbiertas,
      novedadesEscaladas,
      totalInstalaciones,
      instalacionesActivas,
      guardiasEnPauta,
      pendientesPorUrgencia,
    ] = await Promise.all([
      prisma.novedad.count({ where: { ...SOLO_INCIDENCIAS, estado: 'abierta' } }),
      prisma.novedad.count({ where: { ...SOLO_INCIDENCIAS, estado: 'escalada' } }),
      prisma.instalacion.count(),
      prisma.instalacion.count({ where: { estado: 'activo' } }),
      prisma.usuario.count({ where: { rol: ROLES.GGSS, estado: 'activo' } }),
      // Novedades pendientes (no resueltas), de cualquier fecha, agrupadas por urgencia
      prisma.novedad.groupBy({ by: ['urgencia'], where: { ...SOLO_INCIDENCIAS, estado: { not: 'resuelta' } }, _count: { _all: true } }),
    ]);

    // Cobertura: % de turnos de hoy que tienen asistencia
    const coberturaDia = turnos.length > 0
      ? Math.round(((presentes + tardios) / turnos.length) * 100)
      : 0;

    // Resumen por instalación para mapa/tabla global
    const resumenPorInstalacion = await prisma.instalacion.findMany({
      where: instalacionIds ? { id: { in: instalacionIds } } : undefined,
      select: {
        id: true,
        nombre: true,
        nivel_criticidad: true,
        _count: {
          select: {
            novedades: { where: { ...SOLO_INCIDENCIAS, estado: { not: 'resuelta' } } },
          },
        },
      },
    });

    base.kpis = {
      novedadesAbiertas,
      novedadesEscaladas,
      totalInstalaciones,
      instalacionesActivas,
      guardiasEnPauta,
      pendientesPorUrgencia: Object.fromEntries(pendientesPorUrgencia.map((g) => [g.urgencia, g._count._all])),
      coberturaDia,
      resumenPorInstalacion: resumenPorInstalacion.map(i => ({
        id: i.id,
        nombre: i.nombre,
        criticidad: i.nivel_criticidad,
        novedadesActivas: i._count.novedades,
      })),
    };
  }

  // Métricas mensuales exclusivas para Admin
  if (user.rol === ROLES.ADMINISTRADOR) {
    const { fecha: hoy } = ahoraChile();
    const inicioMesISO = `${hoy.slice(0, 7)}-01`;
    const inicioMesTurnos = aFechaDB(inicioMesISO);
    const inicioMesInstantes = instanteChile(inicioMesISO, '00:00');

    const [totalGuardias, turnosMes, asistenciasMes] = await Promise.all([
      prisma.usuario.count({ where: { rol: { in: [ROLES.GGSS] }, estado: 'activo' } }),
      prisma.turno.count({ where: { fecha: { gte: inicioMesTurnos }, estado: { not: 'cancelado' } } }),
      prisma.asistencia.count({ where: { created_at: { gte: inicioMesInstantes } } }),
    ]);

    const coberturaMensual = turnosMes > 0
      ? Math.min(100, Math.round((asistenciasMes / turnosMes) * 100))
      : 0;

    base.adminStats = { totalGuardias, turnosMes, asistenciasMes, coberturaMensual };
  }

  return base;
};

/**
 * Estado de supervisores activos (para Central).
 */
const getEstadoSupervisores = async () => {
  return prisma.supervisor_Instalacion.findMany({
    include: {
      supervisor: { select: { id: true, nombre: true, email: true, estado: true } },
      instalacion: { select: { id: true, nombre: true, nivel_criticidad: true } },
    },
    orderBy: { instalacion: { nombre: 'asc' } },
  });
};

module.exports = { getDashboardHoy, getEstadoSupervisores };
