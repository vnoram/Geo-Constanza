jest.mock('../../config/database', () => ({ prisma: {
  turno: { findMany: jest.fn() }, novedad: { findMany: jest.fn() }, solicitud: { findMany: jest.fn() }, asistencia: { findMany: jest.fn() },
} }));
const { prisma } = require('../../config/database');
const { construirAlertas, listarMias } = require('../alertasGuardia.service');
const { aFechaDB, instanteChile } = require('../../utils/fechaChile');

const ahora = instanteChile('2026-11-22', '20:00');
const turno = (id, fecha, ini, fin) => ({ id, fecha: aFechaDB(fecha), hora_inicio: ini, hora_fin: fin, instalacion: { nombre: 'Plaza Sur' } });

test('avisa el próximo turno dentro de 36 h y lo deja primero', () => {
  const r = construirAlertas({
    ahora, turnos: [turno('t2', '2026-11-23', '07:00', '19:00'), turno('t9', '2026-11-30', '07:00', '19:00')],
    solicitudes: [{ id: 's1', tipo: 'turno_extra', estado: 'aprobada', comentario_revision: 'Ok', revisor: { nombre: 'Marcela' }, updated_at: new Date('2026-11-22T22:00:00Z') }],
  });
  expect(r.map((a) => a.id)).toEqual(['turno-t2', 'solicitud-s1']);
  expect(r[0]).toMatchObject({ nivel: 'warning', titulo: 'Próximo turno: 07:00 — 19:00', detalle: 'Plaza Sur' });
});

test('un turno que ya terminó o está lejos no genera aviso; el que está en curso se informa como tal', () => {
  expect(construirAlertas({ ahora, turnos: [turno('t0', '2026-11-22', '07:00', '19:00'), turno('t9', '2026-11-30', '07:00', '19:00')] })).toEqual([]);
  const enCurso = construirAlertas({ ahora, turnos: [turno('t1', '2026-11-22', '19:00', '07:00')] });
  expect(enCurso[0]).toMatchObject({ nivel: 'info', titulo: 'Turno en curso: 19:00 — 07:00' });
});

test('novedades, solicitudes y marcajes pendientes no generan alerta; los resueltos sí, con su nivel', () => {
  const f = new Date('2026-11-22T15:00:00Z');
  const r = construirAlertas({
    ahora,
    novedades: [
      { id: 'n1', numero: 7, tipo: 'Robo', estado: 'escalada', responsable: { nombre: 'Patricio' }, fecha_atencion: f, created_at: f },
      { id: 'n2', numero: 8, tipo: 'Ronda', estado: 'abierta', created_at: f },
    ],
    solicitudes: [{ id: 's1', tipo: 'vacaciones', estado: 'pendiente', updated_at: f }],
    marcajes: [
      { id: 'a1', revision_estado: 'rechazado', comentario_revision: 'Fuera', revisado_en: f, hora_entrada: f },
      { id: 'a2', revision_estado: null, hora_entrada: f },
    ],
  });
  expect(r.map((a) => [a.id, a.nivel])).toEqual([['novedad-n1', 'warning'], ['marcaje-a1', 'error']]);
});

test('la consulta siempre va acotada a la empresa y al usuario del token', async () => {
  prisma.turno.findMany.mockResolvedValue([]); prisma.novedad.findMany.mockResolvedValue([]);
  prisma.solicitud.findMany.mockResolvedValue([]); prisma.asistencia.findMany.mockResolvedValue([]);
  expect(await listarMias({ id: 'g1', empresaId: 'e1' }, ahora)).toEqual([]);
  for (const modelo of ['turno', 'novedad', 'solicitud', 'asistencia']) {
    expect(prisma[modelo].findMany.mock.calls[0][0].where).toMatchObject({ empresa_id: 'e1', usuario_id: 'g1' });
  }
});

test('"Guardia sin marcar" abierta aparece como alerta del guardia, primero y con aviso de marcar', () => {
  const f = new Date('2026-11-22T22:30:00Z');
  const r = construirAlertas({
    ahora, turnos: [turno('t1', '2026-11-22', '19:00', '07:00')],
    sinMarcar: [{ id: 'n9', created_at: f, instalacion: { nombre: 'Plaza Sur' }, turno: { hora_inicio: '19:00' } }],
  });
  expect(r.map((a) => a.id)).toEqual(['sinmarcar-n9', 'turno-t1']);
  expect(r[0]).toMatchObject({ nivel: 'warning', titulo: 'Aún no marcas tu entrada', detalle: expect.stringContaining('19:00') });
});

test('las novedades automáticas no se consultan como novedades del guardia y la "sin marcar" abierta sí como alerta', async () => {
  prisma.turno.findMany.mockResolvedValue([]); prisma.novedad.findMany.mockResolvedValue([]);
  prisma.solicitud.findMany.mockResolvedValue([]); prisma.asistencia.findMany.mockResolvedValue([]);
  await listarMias({ id: 'u1', empresaId: 'e1' }, ahora);
  const consultas = prisma.novedad.findMany.mock.calls.map((c) => c[0].where);
  expect(consultas.some((w) => w.tipo?.notIn?.includes('Guardia sin marcar'))).toBe(true);
  expect(consultas.some((w) => w.tipo === 'Guardia sin marcar' && w.estado.not === 'resuelta')).toBe(true);
});
