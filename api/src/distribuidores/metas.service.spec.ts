import { mesMeta, MetasService } from './metas.service';
describe('Metas comerciales', () => {
  it.each(['2026-00', '2026-13', '26-12', '2026-12-01'])('rechaza mes inválido %s', m => expect(() => mesMeta(m)).toThrow());
  it('impide al distribuidor leer la meta de otra persona', async () => {
    const db = { distribuidor: { findFirst: jest.fn() } }, ajustes = { leer: jest.fn() };
    await expect(new MetasService(db as any, ajustes as any).leer({ empresaId: 1, sucursalId: 2, rol: 'DISTRIBUIDOR', distribuidorId: 3 }, 4, '2026-12')).rejects.toThrow('No tienes acceso');
    expect(db.distribuidor.findFirst).not.toHaveBeenCalled();
    expect(ajustes.leer).not.toHaveBeenCalled();
  });
});
