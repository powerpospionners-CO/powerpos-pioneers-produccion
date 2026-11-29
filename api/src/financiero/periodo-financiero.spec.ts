import { rangoFinanciero } from './periodo-financiero';
import { FinancieroService } from './financiero.service';

describe('Cortes de finanzas y protección de liquidaciones', () => {
  it('rechaza montos inválidos y movimientos manuales que simulan ventas', async () => {
    const s = new FinancieroService({} as any);
    for (const monto of [-1, 0, 'NaN', 1.001, 100000000])
      await expect(s.registrarMovimiento({ tipo: 'EGRESO', categoria: 'OTROS', descripcion: 'Prueba', monto }, 1, 2, 3)).rejects.toThrow('monto');
    await expect(s.registrarMovimiento({ tipo: 'INGRESO', categoria: 'VENTA', descripcion: 'Prueba', monto: 100 }, 1, 2, 3)).rejects.toThrow('módulo de origen');
  });
  it('incluye todo el último día de Colombia y conserva instantes explícitos', () => {
    expect(rangoFinanciero('2026-11-01', '2026-11-30')).toEqual({ gte: new Date('2026-11-01T05:00:00Z'), lte: new Date('2026-12-01T04:59:59.999Z') });
    expect(rangoFinanciero(undefined, '2026-11-30T18:00:00Z').lte).toEqual(new Date('2026-11-30T18:00:00Z'));
    expect(() => rangoFinanciero('2026-02-30')).toThrow();
    expect(() => rangoFinanciero('2026-12-02', '2026-12-01')).toThrow();
  });
  it('no permite editar ni borrar el egreso de una comisión ya liquidada', async () => {
    const db: any = {
      movimientoFinanciero: { findFirst: jest.fn().mockResolvedValue({ tipo: 'EGRESO', pedidoId: null, compraGastoId: null }), findUnique: jest.fn().mockResolvedValue({ comprobante: null }), update: jest.fn(), delete: jest.fn() },
      abonoAdministrativo: { findUnique: jest.fn().mockResolvedValue(null) },
      conciliacionAdministrativa: { findUnique: jest.fn().mockResolvedValue(null) },
      liquidacionDistribuidor: { findUnique: jest.fn().mockResolvedValue({ id: 8 }) },
      $queryRaw: jest.fn(),
    };
    db.$transaction = (fn: any) => fn(db);
    const s = new FinancieroService(db);
    await expect(s.editarMovimiento(10, { monto: 1 }, 2, 4)).rejects.toThrow('liquidación de distribuidor');
    await expect(s.eliminarMovimiento(10, 2, 4)).rejects.toThrow('liquidación de distribuidor');
    expect(db.movimientoFinanciero.update).not.toHaveBeenCalled();
    expect(db.movimientoFinanciero.delete).not.toHaveBeenCalled();
  });
});
