import { Prisma } from '@prisma/client';
import { editarCompra } from './editar-compra';

function escenario(compra: any, producto: any = null) {
  const tx: any = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    compraGasto: {
      findFirst: jest.fn(async ({ where }: any) => (where.id === compra.id && where.empresaId === 1 ? compra : null)),
      update: jest.fn(async ({ data }: any) => ({ ...compra, ...data })),
    },
    producto: {
      findMany: jest.fn().mockResolvedValue(producto ? [producto] : []),
      update: jest.fn(),
    },
    movimientoInventario: { create: jest.fn() },
    detalleCompra: { deleteMany: jest.fn(), createMany: jest.fn() },
    movimientoFinanciero: { update: jest.fn() },
    cuentaAdministrativa: { update: jest.fn() },
    proveedor: { findFirst: jest.fn().mockResolvedValue({ id: 4, nombre: 'Andina', documento: '900' }) },
    saldoInicialCuenta: { findUnique: jest.fn().mockResolvedValue({ desde: new Date('2026-10-01T05:00:00Z') }) },
    auditoria: { create: jest.fn() },
  };
  const db = { $transaction: jest.fn((fn: any) => fn(tx)) };
  return { tx, db };
}

const gaseosa = { id: 7, nombre: 'Gaseosa', activo: true, controlaStock: true, esCombo: false, ventaGranel: false, unidadGranel: null, stockActual: 30, costo: new Prisma.Decimal(250), presentaciones: [{ id: 3, nombre: 'Caja', factorUnidades: 12 }] };
// Compra registrada: 2 cajas (24 unidades) por 6.000.
const compraMercancia = () => ({
  id: 55, empresaId: 1, categoria: 'COMPRA_MERCANCIA', descripcion: 'Compra semanal', monto: new Prisma.Decimal(6000), fecha: new Date('2026-11-20T17:00:00Z'),
  condicionPago: 'CONTADO', proveedorId: null, recepcionOrden: null, cuentaAdministrativa: null, movimiento: { id: 90 },
  detalles: [{ productoId: 7, productoNombre: 'Gaseosa', cantidad: new Prisma.Decimal(2), unidadCompra: 'Caja', factorAplicado: 12, cantidadInventario: 24, subtotal: new Prisma.Decimal(6000) }],
});

describe('Editar compras', () => {
  it('corrige la cantidad de una compra de mercancía moviendo solo la diferencia', async () => {
    const { tx, db } = escenario(compraMercancia(), gaseosa);
    // Eran 3 cajas, no 2: entran 12 unidades más y el egreso pasa a 9.000.
    const r = await editarCompra(db, 55, { items: [{ productoId: 7, presentacionId: 3, cantidad: 3, costoUnitario: 3000 }] }, 2, 1);
    expect(r.monto).toBe(9000);
    // Sin la compra: 6 unidades a (30·250 − 6000)/6 = 250; con la corregida: (1500 + 9000)/42 = 250.
    expect(tx.producto.update).toHaveBeenCalledWith({ where: { id: 7 }, data: { stockActual: 42, costo: 250 } });
    expect(tx.movimientoInventario.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tipo: 'ENTRADA', cantidadMovida: 12, stockAnterior: 30, stockNuevo: 42 }) }));
    expect(tx.detalleCompra.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ compraGastoId: 55, cantidad: 3, cantidadInventario: 36, subtotal: 9000 })] });
    expect(tx.movimientoFinanciero.update).toHaveBeenCalledWith({ where: { id: 90 }, data: expect.objectContaining({ monto: 9000 }) });
    expect(tx.auditoria.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ accion: 'EDITAR', entidad: 'COMPRA_GASTO' }) }));
  });

  it('no deja quitar unidades que ya se vendieron', async () => {
    const { tx, db } = escenario(compraMercancia(), { ...gaseosa, stockActual: 5 });
    await expect(editarCompra(db, 55, { items: [{ productoId: 7, cantidad: 1, costoUnitario: 250 }] }, 2, 1)).rejects.toThrow('solo quedan 5');
    expect(tx.movimientoFinanciero.update).not.toHaveBeenCalled();
  });

  it('cambiar solo la descripción no toca inventario', async () => {
    const { tx, db } = escenario(compraMercancia(), gaseosa);
    await editarCompra(db, 55, { descripcion: 'Factura 88 Postobón' }, 2, 1);
    expect(tx.producto.update).not.toHaveBeenCalled();
    expect(tx.detalleCompra.deleteMany).not.toHaveBeenCalled();
    expect(tx.movimientoFinanciero.update).toHaveBeenCalledWith({ where: { id: 90 }, data: expect.objectContaining({ monto: 6000, descripcion: 'Factura 88 Postobón' }) });
  });

  it('en una compra a crédito conserva lo abonado y no deja bajar de ahí', async () => {
    const compra = { ...compraMercancia(), detalles: [], categoria: 'COMPRA_INSUMOS', condicionPago: 'CREDITO', proveedorId: 4, movimiento: null,
      cuentaAdministrativa: { id: 8, monto: new Prisma.Decimal(500000), saldo: new Prisma.Decimal(200000), anulada: false, abonos: [{ id: 1 }] } };
    const { tx, db } = escenario(compra);
    await editarCompra(db, 55, { monto: 450000 }, 2, 1);
    expect(tx.cuentaAdministrativa.update).toHaveBeenCalledWith({ where: { id: 8 }, data: expect.objectContaining({ monto: 450000, saldo: 150000 }) });
    await expect(editarCompra(db, 55, { monto: 250000 }, 2, 1)).rejects.toThrow('el valor no puede ser menor');
    await expect(editarCompra(db, 55, { proveedorId: null }, 2, 1)).rejects.toThrow('necesita proveedor');
  });

  it('rechaza compras de otra empresa, fechas futuras y cambiar la categoría de una compra con productos', async () => {
    const { db } = escenario(compraMercancia(), gaseosa);
    await expect(editarCompra(db, 55, { descripcion: 'x' }, 2, 9)).rejects.toThrow('Compra no encontrada');
    await expect(editarCompra(db, 55, { fecha: new Date(Date.now() + 86_400_000).toISOString() }, 2, 1)).rejects.toThrow('futura');
    await expect(editarCompra(db, 55, { fecha: '2026-09-01T12:00:00-05:00' }, 2, 1)).rejects.toThrow('inicio del control');
    await expect(editarCompra(db, 55, { categoria: 'NOMINA' as any }, 2, 1)).rejects.toThrow('compra de mercancía');
  });
});
