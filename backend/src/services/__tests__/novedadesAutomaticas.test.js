// Novedades automáticas: "Guardia sin marcar" (incidencia) y registros de rutina del marcaje.
jest.mock('../../config/database', () => ({ prisma: {
  turno: { findMany: jest.fn() },
  solicitud: { findMany: jest.fn() },
  asistencia: { findFirst: jest.fn() },
  novedad: { findMany: jest.fn(), findFirst: jest.fn(), create: jest.fn(), update: jest.fn() },
  novedadHistorial: { create: jest.fn() },
  $transaction: jest.fn(), $executeRaw: jest.fn(),
} }));
jest.mock('../../socket/socketManager', () => ({ getSocketIO: jest.fn(() => ({ to: () => ({ emit: jest.fn() }) })) }));
jest.mock('../../config/tenant', () => ({ empresaActual: () => 'e1' }));
jest.mock('../../utils/folioNovedad', () => ({ siguienteFolio: jest.fn().mockResolvedValue(7) }));
const { prisma } = require('../../config/database');
const { instanteChile } = require('../../utils/fechaChile');
const auto = require('../novedadesAutomaticas.service');
const { evaluarUrgencia, TIPOS_RUTINA, TIPOS_AUTOMATICOS } = require('../priorizacion.service');

const turno = (extra = {}) => ({
  id: 'T1', fecha: new Date('2026-11-30T00:00:00Z'), hora_inicio: '19:00', hora_fin: '07:00', usuario_id: 'u1', instalacion_id: 'i1',
  instalacion: { id: 'i1', nombre: 'Yale', estado: 'activo', tolerancia_atraso_minutos: 15 }, asistencias: [], ...extra,
});
const a = (hora) => instanteChile('2026-11-30', hora);

beforeEach(() => {
  jest.resetAllMocks();
  auto._reiniciar();
  prisma.$transaction.mockImplementation((cb) => cb(prisma));
  prisma.$executeRaw.mockResolvedValue(1);
  prisma.turno.findMany.mockResolvedValue([turno()]);
  prisma.solicitud.findMany.mockResolvedValue([]);
  prisma.novedad.findMany.mockResolvedValue([]);
  prisma.novedad.findFirst.mockResolvedValue(null);
  prisma.asistencia.findFirst.mockResolvedValue(null);
  prisma.novedad.create.mockImplementation(async ({ data }) => ({ id: 'n1', created_at: new Date(), ...data }));
  prisma.novedadHistorial.create.mockResolvedValue({});
  require('../../utils/folioNovedad').siguienteFolio.mockResolvedValue(7);
});

describe('tipos', () => {
  test('"Guardia sin marcar" es incidencia amarilla; el resto de lo automático es rutina', () => {
    expect(evaluarUrgencia('Guardia sin marcar')).toBe('amarillo');
    expect(TIPOS_RUTINA).not.toContain('Guardia sin marcar');
    for (const t of TIPOS_AUTOMATICOS.filter((x) => x !== 'Guardia sin marcar')) expect(TIPOS_RUTINA).toContain(t);
  });
});

describe('revisarAusencias', () => {
  test('crea "Guardia sin marcar" al vencer la tolerancia sin entrada', async () => {
    const r = await auto.revisarAusencias(a('19:16'));
    expect(r).toHaveLength(1);
    expect(prisma.novedad.create.mock.calls[0][0].data).toMatchObject({
      tipo: 'Guardia sin marcar', urgencia: 'amarillo', usuario_id: 'u1', instalacion_id: 'i1', turno_id: 'T1', numero: 7 });
  });
  test('no crea nada dentro de la tolerancia', async () => {
    expect(await auto.revisarAusencias(a('19:10'))).toEqual([]);
    expect(prisma.novedad.create).not.toHaveBeenCalled();
  });
  test('respeta la tolerancia propia de la instalación', async () => {
    prisma.turno.findMany.mockResolvedValue([turno({ instalacion: { id: 'i1', estado: 'activo', tolerancia_atraso_minutos: 30 } })]);
    expect(await auto.revisarAusencias(a('19:20'))).toEqual([]);
    auto._reiniciar();
    expect(await auto.revisarAusencias(a('19:31'))).toHaveLength(1);
  });
  test('no duplica: si ya existe o ya hay entrada, no crea', async () => {
    prisma.novedad.findMany.mockResolvedValue([{ turno_id: 'T1' }]);
    expect(await auto.revisarAusencias(a('19:30'))).toEqual([]);
    auto._reiniciar(); prisma.novedad.findMany.mockResolvedValue([]);
    prisma.turno.findMany.mockResolvedValue([turno({ asistencias: [{ id: 'as1' }] })]);
    expect(await auto.revisarAusencias(a('19:30'))).toEqual([]);
    expect(prisma.novedad.create).not.toHaveBeenCalled();
  });
  test('si otra consulta la creó mientras tanto, la transacción no duplica', async () => {
    prisma.novedad.findFirst.mockResolvedValue({ id: 'ya' });
    expect(await auto.revisarAusencias(a('19:30'))).toEqual([]);
  });
  test('omite turnos con vacaciones o ausencia aprobada, sin guardia, cancelados lejanos o ya terminados', async () => {
    prisma.solicitud.findMany.mockResolvedValue([{ usuario_id: 'u1', fecha_desde: new Date('2026-11-29T00:00:00Z'), fecha_hasta: new Date('2026-12-02T00:00:00Z') }]);
    expect(await auto.revisarAusencias(a('19:30'))).toEqual([]);
    auto._reiniciar(); prisma.solicitud.findMany.mockResolvedValue([]);
    expect(await auto.revisarAusencias(instanteChile('2026-12-01', '07:30'))).toEqual([]); // terminó
  });
  test('máximo una pasada por minuto', async () => {
    await auto.revisarAusencias(a('19:30'));
    prisma.turno.findMany.mockClear();
    await auto.revisarAusencias(new Date(a('19:30').getTime() + 20000));
    expect(prisma.turno.findMany).not.toHaveBeenCalled();
  });
});

describe('alMarcarEntrada', () => {
  const asistencia = (min) => ({ hora_entrada: a('19:42'), minutos_retraso: min });
  test('con una "sin marcar" abierta: la cierra con comentario y deja "Entrada tardía"', async () => {
    prisma.novedad.findMany.mockResolvedValue([{ id: 'aus', estado: 'abierta' }]);
    await auto.alMarcarEntrada({ turno: turno(), asistencia: asistencia(42), estado: 'tardio', gps: { resultado: 'dentro' } });
    expect(prisma.novedad.update).toHaveBeenCalledWith({ where: { id: 'aus' }, data: expect.objectContaining({
      estado: 'resuelta', comentario_cierre: expect.stringContaining('19:42') }) });
    expect(prisma.novedadHistorial.create).toHaveBeenCalledWith({ data: expect.objectContaining({ novedad_id: 'aus', accion: 'resolver' }) });
    expect(prisma.novedad.create.mock.calls[0][0].data).toMatchObject({ tipo: 'Entrada tardía', urgencia: 'verde' });
  });
  test('entrada a tiempo: solo "Entrada registrada"', async () => {
    await auto.alMarcarEntrada({ turno: turno(), asistencia: asistencia(0), estado: 'normal', gps: { resultado: 'dentro' } });
    expect(prisma.novedad.update).not.toHaveBeenCalled();
    expect(prisma.novedad.create.mock.calls[0][0].data).toMatchObject({ tipo: 'Entrada registrada' });
  });
  test('fuera de la geocerca queda anotado', async () => {
    await auto.alMarcarEntrada({ turno: turno(), asistencia: asistencia(0), estado: 'normal', gps: { resultado: 'por_revisar' } });
    expect(prisma.novedad.create.mock.calls[0][0].data).toMatchObject({ gps_dentro_rango: false });
  });
});

describe('salida y cierre automático', () => {
  test('salida deja registro con las horas trabajadas', async () => {
    await auto.alMarcarSalida({ turno: turno(), horaSalida: instanteChile('2026-12-01', '07:02'), horasTrabajadas: 12.0 });
    expect(prisma.novedad.create.mock.calls[0][0].data).toMatchObject({ tipo: 'Salida registrada', descripcion: expect.stringContaining('07:02') });
  });
  test('cierre automático se registra una sola vez por turno', async () => {
    await auto.alCierreAutomatico(prisma, turno(), instanteChile('2026-12-01', '07:00'));
    expect(prisma.novedad.create.mock.calls[0][0].data).toMatchObject({ tipo: 'Cierre automático' });
    prisma.novedad.create.mockClear(); prisma.novedad.findFirst.mockResolvedValue({ id: 'x' });
    await auto.alCierreAutomatico(prisma, turno(), instanteChile('2026-12-01', '07:00'));
    expect(prisma.novedad.create).not.toHaveBeenCalled();
  });
});
