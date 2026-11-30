// src/services/priorizacion.service.js

/**
 * Servicio encargado de determinar la urgencia y priorización
 * de las novedades reportadas.
 *
 * Niveles: 'rojo' > 'amarillo' > 'verde'
 */

// Matriz de riesgo: tipo de novedad → urgencia base
const MATRIZ_URGENCIA = {
  // ── ROJO: Amenaza inmediata a personas o propiedad ─────────────
  'Robo':                 'rojo',
  'Robo en progreso':     'rojo',
  'Intrusión':            'rojo',
  'Incendio':             'rojo',
  'Agresión':             'rojo',
  'Emergencia médica':    'rojo',

  // ── AMARILLO: Anomalía que requiere atención ────────────────────
  'Falla técnica':        'amarillo',
  'Puerta abierta':       'amarillo',
  'Acceso no autorizado': 'amarillo',
  'Vandalismo':           'amarillo',
  'Alarma activada':      'amarillo',
  'Mantenimiento':        'amarillo',

  // ── VERDE: Novedad informativa o rutinaria ──────────────────────
  'Ronda':                'verde',
  'Sin novedad':          'verde',
  'Fin de ronda':         'verde',
  'Cambio de turno':      'verde',

  // ── Generadas por el sistema a partir de los marcajes ───────────
  'Guardia sin marcar':   'amarillo', // incidencia: el supervisor debe actuar
  'Entrada registrada':   'verde',
  'Entrada tardía':       'verde',
  'Salida registrada':    'verde',
  'Cierre automático':    'verde',
};

const TIPO_AUSENTE = 'Guardia sin marcar';
// Las escribe el sistema, no el guardia: no valen como el "reporte del turno" que exige la salida.
const TIPOS_AUTOMATICOS = [TIPO_AUSENTE, 'Entrada registrada', 'Entrada tardía', 'Salida registrada', 'Cierre automático'];

/**
 * Evalúa la urgencia de una novedad basado en su tipo.
 * Si el tipo no está en la matriz, retorna 'amarillo' como precaución.
 *
 * @param {string} tipoNovedad - Tipo de novedad (ej: 'Robo', 'Ronda')
 * @returns {'rojo'|'amarillo'|'verde'} Nivel de urgencia
 */
const evaluarUrgencia = (tipoNovedad) => {
  if (!tipoNovedad) return 'amarillo';
  return MATRIZ_URGENCIA[tipoNovedad] ?? 'amarillo';
};

// Tipos de rutina (urgencia verde): van al "libro de rondas", no cuentan como incidencia.
const TIPOS_RUTINA = Object.keys(MATRIZ_URGENCIA).filter((t) => MATRIZ_URGENCIA[t] === 'verde');

/** Filtro Prisma para dejar fuera la rutina (rondas, cambios de turno, sin novedad). */
const SOLO_INCIDENCIAS = { tipo: { notIn: TIPOS_RUTINA } };

module.exports = {
  evaluarUrgencia,
  TIPOS_RUTINA,
  SOLO_INCIDENCIAS,
  TIPO_AUSENTE,
  TIPOS_AUTOMATICOS,
  TIPOS_SIN_REPORTE_CIERRE: TIPOS_RUTINA.filter(tipo => tipo !== 'Sin novedad'),
};
