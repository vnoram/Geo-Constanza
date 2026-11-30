jest.mock('../../config/database', () => ({ prisma: {
  $transaction: jest.fn(),
  novedad: { create: jest.fn(), update: jest.fn(), findUnique: jest.fn(), findUniqueOrThrow: jest.fn() },
  novedadHistorial: { create: jest.fn(), findMany: jest.fn() },
  usuario: { findUnique: jest.fn() }, turno: { findMany: jest.fn() }, asistencia: { findFirst: jest.fn() },
  empresa: { update: jest.fn() },
} }));
// Estas pruebas simulan la base: el contexto de empresa se fija aquí (en producción lo abre authenticate).
jest.mock('../../config/tenant', () => ({ empresaActual: () => 'e1', conEmpresa: (_e, fn) => fn() }));
jest.mock('../../socket/socketManager', () => ({ getSocketIO: jest.fn() }));
jest.mock('../../utils/azureStorage', () => ({ generarUrlLectura: jest.fn() }));
jest.mock('../../config/logger', () => ({ logger: { error: jest.fn(), warn: jest.fn() } }));
jest.mock('../supervisor.helper', () => ({ resolverInstalacionesSupervisor: jest.fn(), exigirAlcanceInstalacion: jest.fn() }));
jest.mock('../../utils/fechaChile', () => ({ ...jest.requireActual('../../utils/fechaChile'),
  turnosDeHoy: () => ({ where: {}, incluir: () => true }),
}));
const { prisma } = require('../../config/database');
const service = require('../novedades.service');
const { ROLES } = require('../../constants/roles');

beforeEach(() => {
  jest.resetAllMocks();
  prisma.novedad.findMany = jest.fn().mockResolvedValue([]);
  prisma.novedad.count = jest.fn().mockResolvedValue(0);
});

test('el libro del guardia es el de su instalación, no solo lo que él reportó', async () => {
  prisma.turno.findMany.mockResolvedValue([{ instalacion_id: 'i1' }]);
  prisma.usuario.findUnique.mockResolvedValue({ instalacion_asignada_id: 'i2' });
  await service.listar({}, { id: 'g1', rol: ROLES.GGSS });
  const { where } = prisma.novedad.findMany.mock.calls[0][0];
  expect(where.usuario_id).toBeUndefined();
  expect(where.instalacion_id).toEqual({ in: ['i1', 'i2'] });
  expect(where.tipo).toEqual({ notIn: expect.arrayContaining(['Guardia sin marcar']) });
});

test('el guardia no puede pedir el libro de una instalación ajena', async () => {
  prisma.turno.findMany.mockResolvedValue([{ instalacion_id: 'i1' }]);
  prisma.usuario.findUnique.mockResolvedValue({ instalacion_asignada_id: null });
  await expect(service.listar({ instalacion_id: 'otra' }, { id: 'g1', rol: ROLES.GGSS })).rejects.toMatchObject({ statusCode: 403 });
});
