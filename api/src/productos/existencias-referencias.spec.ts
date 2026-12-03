import { ExistenciasReferenciasService } from './existencias-referencias.service';
describe('Cantidades físicas de las referencias', () => {
  function caso() {
    const db: any = {
      $executeRawUnsafe: jest.fn(),
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([]),
      producto: {
        findFirst: jest
          .fn()
          .mockResolvedValue({
            stockActual: 20,
            controlaStock: true,
            esCombo: false,
            ventaGranel: false,
          }),
      },
      productoCodigoBarras: {
        findFirst: jest.fn().mockResolvedValue({ id: 11 }),
      },
      auditoria: { create: jest.fn() },
    };
    db.$transaction = (fn: any) => fn(db);
    return { db, service: new ExistenciasReferenciasService(db) };
  }
  it('distribuye unidades existentes sin incrementar el inventario del producto', async () => {
    const { db, service } = caso();
    await expect(service.configurar(2, 7, 11, 8, 4)).resolves.toEqual({
      cantidad: 8,
      reservada: 0,
      stockActual: 8,
    });
    expect(db.auditoria.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          empresaId: 2,
          detalle: { productoId: 7, anterior: null, cantidad: 8, reservada: 0 },
        }),
      }),
    );
    expect(db.producto.update).toBeUndefined();
  });
  it('rechaza referencias ajenas, cantidades inválidas y reparto mayor que el total', async () => {
    const { db, service } = caso();
    await expect(service.configurar(2, 7, 11, -1, 4)).rejects.toThrow('entero');
    await expect(service.configurar(2, 7, 11, 1.5, 4)).rejects.toThrow(
      'entero',
    );
    await expect(service.configurar(2, 7, 11, 21, 4)).rejects.toThrow(
      'superan',
    );
    db.productoCodigoBarras.findFirst.mockResolvedValue(null);
    await expect(service.configurar(2, 7, 11, 1, 4)).rejects.toThrow(
      'no pertenece',
    );
    expect(db.auditoria.create).not.toHaveBeenCalled();
  });
  it('no reduce el conteo por debajo de pedidos reservados', async () => {
    const { service } = caso();
    jest
      .spyOn(service, 'leer')
      .mockResolvedValue([
        { referenciaId: 11, productoId: 7, cantidad: 8, reservada: 3 },
      ]);
    await expect(service.configurar(2, 7, 11, 2, 4)).rejects.toThrow(
      'reservadas',
    );
  });
  it('descuenta o reserva con condición atómica por empresa y no permite sobreventa', async () => {
    const { db, service } = caso();
    await service.consumir(db, 2, 11, 1, true);
    const [sql, ...args] = db.$executeRaw.mock.calls[0];
    expect(sql.join('?')).toContain('cantidad - reservada >=');
    expect(args).toEqual([1, 2, 11, 1]);
    db.$executeRaw.mockResolvedValue(0);
    await expect(service.consumir(db, 2, 11, 1)).rejects.toThrow(
      'no tiene suficientes',
    );
  });
  it('libera solo reservas históricas del pedido y repone sin crear una segunda entrada', async () => {
    const { db, service } = caso();
    await service.liberar(db, 2, [
      {
        productoId: 7,
        codigoVarianteId: 11,
        cantidad: 2,
        reservaReferencia: true,
      },
      { productoId: 8, cantidad: 5 },
    ]);
    expect(db.$executeRaw).toHaveBeenCalledTimes(1);
    await service.reponer(db, 2, 11, 2);
    expect(db.$executeRaw).toHaveBeenCalledTimes(2);
    db.$executeRaw.mockResolvedValue(0);
    await expect(service.reponer(db, 3, 11, 1)).rejects.toThrow(
      'No se pudo reponer',
    );
  });
  it('rechaza sobrescribir un conteo que cambió después de abrirlo', async () => {
    const { service } = caso();
    jest
      .spyOn(service, 'leer')
      .mockResolvedValue([
        { referenciaId: 11, productoId: 7, cantidad: 7, reservada: 0 },
      ]);
    await expect(service.configurar(2, 7, 11, 8, 4, 8)).rejects.toThrow(
      'cambió mientras editabas',
    );
  });
  it('conserva una transacción antigua utilizable cuando todavía no existe la tabla', async () => {
    const { db, service } = caso();
    const tx: any = {
      $executeRaw: jest.fn(),
      $queryRaw: jest
        .fn()
        .mockRejectedValue({ code: 'P2010', meta: { code: '42P01' } }),
    };
    expect(await service.leer(2, tx)).toEqual([]);
    expect(tx.$executeRaw.mock.calls.map((c: any) => c[0][0])).toEqual([
      'SAVEPOINT referencia_stock_lectura',
      'ROLLBACK TO SAVEPOINT referencia_stock_lectura',
      'RELEASE SAVEPOINT referencia_stock_lectura',
    ]);
    expect(db.$executeRawUnsafe).not.toHaveBeenCalled();
  });
});
