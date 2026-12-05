import { validarNovedad, NovedadesService } from './novedades.service';
describe('Novedades laborales', () => {
  const dato = { tipo: 'HORAS_EXTRA', desde: '2026-12-01', hasta: '2026-12-02', horas: '1.10', observacion: 'Horas revisadas por el empleador', revisado: true, clave: 'prueba-idempotente-123' };
  it('acepta decimales válidos y rechaza rango, fecha o cantidad incorrectos', () => {
    expect(validarNovedad(dato).horas).toBe(1.1);
    for (const d of [{ ...dato, desde: '2026-02-30' }, { ...dato, hasta: '2026-11-01' }, { ...dato, horas: '1.111' }, { ...dato, horas: true }, { ...dato, revisado: false }]) expect(() => validarNovedad(d)).toThrow();
  });
  it('no guarda una novedad si el empleado no pertenece al expediente autenticado', async () => {
    const tx = {};
    const store = { preparar: jest.fn(), bloquear: jest.fn(), prisma: { $transaction: jest.fn(fn => fn(tx)) }, obtener: jest.fn().mockRejectedValue(Error('Registro no encontrado')), crear: jest.fn() };
    const a = { empresaId: 2, sucursalId: 3, id: 4 };
    await expect(new NovedadesService(store as any).guardar(a, { ...dato, empleadoId: 'ajeno' })).rejects.toThrow('Registro no encontrado');
    expect(store.obtener).toHaveBeenCalledWith(a, 'ajeno', 'EMPLEADO', tx);
    expect(store.bloquear.mock.invocationCallOrder[0]).toBeLessThan(store.obtener.mock.invocationCallOrder[0]);
    expect(store.crear).not.toHaveBeenCalled();
  });
});
