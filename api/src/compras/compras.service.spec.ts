import { BadRequestException } from '@nestjs/common';
import { CategoriaMovimiento, Prisma } from '@prisma/client';
import { ComprasService } from './compras.service';

describe('ComprasService', () => {
  it('calcula el saldo disponible sin volver a restar el costo de venta', async () => {
    const desde = new Date('2026-10-01T12:00:00.000Z');
    const prisma: any = {
      saldoInicialCuenta: {
        findUnique: jest.fn().mockResolvedValue({
          monto: new Prisma.Decimal(5_000_000),
          desde,
          creadoEn: desde,
          usuario: { nombre: 'Admin' },
        }),
      },
      movimientoFinanciero: {
        findMany: jest.fn().mockResolvedValue([
          { tipo: 'INGRESO', categoria: 'VENTA', monto: new Prisma.Decimal(100_000) },
          { tipo: 'EGRESO', categoria: 'NOMINA', monto: new Prisma.Decimal(20_000) },
          { tipo: 'EGRESO', categoria: 'COSTO_VENTA', monto: new Prisma.Decimal(35_000) },
        ]),
      },
    };
    const service = new ComprasService(prisma);

    const saldo = await service.obtenerSaldo(1);

    expect(saldo.saldoDisponible).toBe(5_080_000);
    expect(prisma.movimientoFinanciero.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { empresaId: 1, fecha: { gte: desde, lte: expect.any(Date) } },
    }));
  });

  it('bloquea los egresos hasta que el admin registre el saldo inicial real', async () => {
    const prisma: any = {
      saldoInicialCuenta: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const service = new ComprasService(prisma);

    await expect(service.registrar({
      categoria: CategoriaMovimiento.NOMINA,
      descripcion: 'Nómina de octubre',
      monto: 1_000_000,
    }, 2, 1, 1)).rejects.toThrow(BadRequestException);
  });

  it('registra una factura de mercancía sin cantidades: descuenta el dinero sin tocar existencias ni costos', async () => {
    const desde = new Date('2026-10-01T12:00:00.000Z');
    const tx: any = {
      $queryRaw: jest.fn(),
      producto: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
      movimientoInventario: { create: jest.fn() },
      compraGasto: { create: jest.fn().mockImplementation(({ data }) => ({ id: 77, ...data, detalles: data.detalles.create })) },
      movimientoFinanciero: { create: jest.fn() },
      auditoria: { create: jest.fn() },
    };
    const prisma: any = {
      saldoInicialCuenta: { findUnique: jest.fn().mockResolvedValue({ desde }) },
      sucursal: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) },
      $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(tx)),
    };
    const service = new ComprasService(prisma);
    const base = { categoria: CategoriaMovimiento.COMPRA_MERCANCIA, descripcion: 'Factura 123 · Distribuidora', sinCantidades: true };

    const compra = await service.registrar({ ...base, monto: 850_000, fecha: '2026-11-20T12:00:00-05:00' }, 2, 1, 1);

    expect(compra.monto).toBe(850_000);
    expect(compra.detalles).toEqual([]);
    expect(tx.producto.update).not.toHaveBeenCalled();
    expect(tx.movimientoInventario.create).not.toHaveBeenCalled();
    expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ tipo: 'EGRESO', categoria: 'COMPRA_MERCANCIA', monto: 850_000, compraGastoId: 77 }),
    }));
    expect(tx.auditoria.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ detalle: expect.objectContaining({ sinCantidades: true }) }) }));
    await expect(service.registrar({ ...base, monto: 1000, items: [{ productoId: 7, cantidad: 1, costoUnitario: 1000 }] }, 2, 1, 1)).rejects.toThrow('no lleva productos');
    await expect(service.registrar({ ...base, categoria: CategoriaMovimiento.NOMINA, monto: 1000 }, 2, 1, 1)).rejects.toThrow('Solo una compra de mercancía');
    await expect(service.registrar({ ...base, monto: 0 }, 2, 1, 1)).rejects.toThrow('El monto debe ser mayor a cero');
    await expect(service.registrar({ ...base, monto: 1000, fecha: '2026-09-01T12:00:00-05:00' }, 2, 1, 1)).rejects.toThrow('inicio del control de saldo');
    await expect(service.registrar({ ...base, monto: 1000, fecha: new Date(Date.now() + 86_400_000).toISOString() }, 2, 1, 1)).rejects.toThrow('futura');
  });

  it('registra compra de mercancía, actualiza existencias y deja el egreso auditado en una transacción', async () => {
    const desde = new Date(Date.now() - 60_000);
    const producto = {
      id: 7,
      empresaId: 1,
      nombre: 'Gaseosa',
      activo: true,
      controlaStock: true,
      esCombo: false,
      ventaGranel: false,
      unidadGranel: null,
      stockActual: 10,
      costo: new Prisma.Decimal(200),
      precio: new Prisma.Decimal(300),
      presentaciones: [{ id: 3, nombre: 'Caja', factorUnidades: 12, activo: true }],
    };
    const tx: any = {
      $queryRaw: jest.fn().mockResolvedValue([{ id: 7 }]),
      producto: {
        findMany: jest.fn().mockResolvedValue([producto]),
        update: jest.fn().mockResolvedValue({}),
      },
      movimientoInventario: { create: jest.fn() },
      compraGasto: {
        create: jest.fn().mockImplementation(({ data }) => ({
          id: 55,
          ...data,
          detalles: data.detalles.create,
        })),
      },
      movimientoFinanciero: { create: jest.fn() },
      auditoria: { create: jest.fn() },
    };
    const prisma: any = {
      saldoInicialCuenta: { findUnique: jest.fn().mockResolvedValue({ desde }) },
      sucursal: { findFirst: jest.fn().mockResolvedValue({ id: 1 }) },
      $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(tx)),
    };
    const service = new ComprasService(prisma);

    const compra = await service.registrar({
      categoria: CategoriaMovimiento.COMPRA_MERCANCIA,
      descripcion: 'Compra semanal',
      items: [{ productoId: 7, presentacionId: 3, cantidad: 2, costoUnitario: 3_000 }],
    }, 2, 1, 1);

    expect(compra.monto).toBe(6_000);
    // La unidad pasó de $200 a $250: el margen cae del 33,3 % al 16,7 %.
    expect(compra.alertasMargen).toEqual([expect.objectContaining({ productoId: 7, costoNuevo: 250, subioPorcentaje: 25, margenAnterior: 33.3, margenNuevo: 16.7, precioSugerido: 380, pierde: false })]);
    expect(tx.producto.update).toHaveBeenCalledWith({
      where: { id: 7 },
      data: { stockActual: 34, costo: 235.29 },
    });
    expect(tx.movimientoInventario.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        tipo: 'ENTRADA',
        cantidadMovida: 24,
        stockAnterior: 10,
        stockNuevo: 34,
      }),
    }));
    expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ tipo: 'EGRESO', monto: 6_000, compraGastoId: 55 }),
    }));
    expect(tx.auditoria.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ accion: 'CREAR', entidad: 'COMPRA_GASTO', entidadId: 55 }),
    }));
    const conEnvio = await service.registrar({
      categoria: CategoriaMovimiento.COMPRA_MERCANCIA,
      descripcion: 'Compra con IVA incluido y flete',
      costoEnvio: 600,
      items: [{ productoId: 7, presentacionId: 3, cantidad: 2, costoUnitario: 3000 }],
    }, 2, 1, 1);
    expect(conEnvio.monto).toBe(6600);
    expect(tx.producto.update).toHaveBeenLastCalledWith({ where: { id: 7 }, data: { stockActual: 34, costo: 252.94 } });
    expect(tx.movimientoFinanciero.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ monto: 6600 }) }));
    expect(tx.auditoria.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ detalle: expect.objectContaining({ ivaIncluido: true, costoEnvio: 600, distribucionEnvio: [600] }) }) }));
  });
});
