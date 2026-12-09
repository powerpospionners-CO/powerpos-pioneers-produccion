import { mesMeta, MetasService } from './metas.service';
describe('Metas comerciales', () => {
  it.each(['2026-00', '2026-13', '26-12', '2026-12-01'])('rechaza mes inválido %s', m => expect(() => mesMeta(m)).toThrow());
  it('impide al distribuidor leer la meta de otra persona', async () => {
    const db = { distribuidor: { findFirst: jest.fn() } }, ajustes = { leer: jest.fn() };
    await expect(new MetasService(db as any, ajustes as any).leer({ empresaId: 1, sucursalId: 2, rol: 'DISTRIBUIDOR', distribuidorId: 3 }, 4, '2026-12')).rejects.toThrow('No tienes acceso');
    expect(db.distribuidor.findFirst).not.toHaveBeenCalled();
    expect(ajustes.leer).not.toHaveBeenCalled();
  });
  it('calcula el avance del mes con las ventas entregadas ese mes', async () => {
    const pedidos = [
      { id: 1, distribuidorId: 4, estado: 'ENTREGADO', total: 100000, comisionMonto: 0, liquidacionId: null, creadoEn: new Date('2026-11-28T15:00:00Z') },
      { id: 2, distribuidorId: 4, estado: 'ENTREGADO', total: 50000, comisionMonto: 0, liquidacionId: null, creadoEn: new Date('2026-12-02T15:00:00Z') },
      { id: 3, distribuidorId: 4, estado: 'ENTREGADO', total: 70000, comisionMonto: 0, liquidacionId: null, creadoEn: new Date('2026-11-10T15:00:00Z') },
    ];
    const db: any = {
      distribuidor: { findFirst: jest.fn().mockResolvedValue({ id: 4 }) },
      pedidoDistribuidor: { findMany: jest.fn().mockResolvedValue(pedidos) },
      // 1 se creó en noviembre pero se entregó en diciembre; 3 se entregó en noviembre.
      auditoria: { findMany: jest.fn().mockResolvedValue([1, 2, 3].map((i) => ({ entidadId: i, detalle: { pedidoCajaId: 100 + i } }))) },
      pedido: { findMany: jest.fn().mockResolvedValue([
        { id: 101, estado: 'ENTREGADO', creadoEn: new Date('2026-12-01T06:00:00Z'), cuentaCredito: null, operacionesCaja: [] },
        { id: 102, estado: 'ENTREGADO', creadoEn: new Date('2026-12-02T16:00:00Z'), cuentaCredito: null, operacionesCaja: [] },
        { id: 103, estado: 'ENTREGADO', creadoEn: new Date('2026-12-01T04:59:00Z'), cuentaCredito: null, operacionesCaja: [] },
      ]) },
    };
    const ajustes = { leer: jest.fn().mockResolvedValue({ mes: '2026-12', monto: 500000, version: 1 }) };
    const r = await new MetasService(db, ajustes as any).avance({ empresaId: 1, sucursalId: 2, rol: 'DISTRIBUIDOR', distribuidorId: 4 }, 4, '2026-12');
    expect(r).toEqual({ mes: '2026-12', meta: 500000, ventas: 150000, cantidad: 2 });
    expect(db.pedidoDistribuidor.findMany.mock.calls[0][0].where).toMatchObject({ empresaId: 1, distribuidorId: 4 });
  });
});
