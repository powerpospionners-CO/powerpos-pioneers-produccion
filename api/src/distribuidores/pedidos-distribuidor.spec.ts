import { BadRequestException } from '@nestjs/common';
import { PedidosDistribuidorService, conReferencias } from './pedidos-distribuidor.service';

function escenario(stockActualizado = 1) {
  const tx: any = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    auditoria: { findMany: jest.fn().mockResolvedValue([]), create: jest.fn() },
    distribuidor: { findFirst: jest.fn().mockResolvedValue({ id: 7, sucursalId: 2, codigo: 'DIST-001', porcentajeComision: 10, activo: true }) },
    producto: {
      findFirst: jest.fn().mockResolvedValue({ id: 5, stockActual: stockActualizado ? 100 : 0, nombre: 'Arroz', precio: 10000, costo: 6000, disponible: true, activo: true, controlaStock: true }),
      updateMany: jest.fn().mockResolvedValue({ count: stockActualizado }),
      update: jest.fn().mockResolvedValue({}),
    },
    productoPresentacion: { findFirst: jest.fn() },
    pedidoDistribuidor: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn().mockImplementation(async ({ data }) => ({ id: 1, numero: data.numero, total: data.total, comisionMonto: data.comisionMonto, comisionPorcentaje: data.comisionPorcentaje })),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    movimientoFinanciero: { create: jest.fn().mockResolvedValue({ id: 1 }) },
  };
  const prisma: any = { $transaction: jest.fn((cb: any) => cb(tx)) };
  const service = new PedidosDistribuidorService(prisma, {} as any);
  return { tx, service };
}

describe('Pedidos de distribuidor', () => {
  const datos = { modalidad:'PAGO_ANTES', clave:'pedido-prueba-1', items: [{ productoId: 5, cantidad: 3 }] };
  it('rechaza productos agotados aunque tengan desactivado el control de stock', async () => {
    const { tx, service } = escenario();
    tx.producto.findFirst.mockResolvedValue({ id: 5, nombre: 'Chile agotado', precio: 80, disponible: true, controlaStock: false, stockActual: 0 });
    await expect(service.crearPedido(datos, 7, 2, 1, 9)).rejects.toThrow('Existencias insuficientes');
    expect(tx.pedidoDistribuidor.create).not.toHaveBeenCalled();
  });

  it('permite pedir chile por gramos y calcula precio, comisión y existencias con el peso real', async () => {
    const { tx, service } = escenario();
    tx.producto.findFirst.mockResolvedValue({ id: 5, nombre: 'Chile picoso', precio: 80, ventaGranel: true, unidadGranel: 'kg', stockActual: 1000, disponible: true, controlaStock: true });
    const resultado = await service.crearPedido({ ...datos, items: [{ productoId: 5, cantidad: 250 }] }, 7, 2, 1, 9);
    expect(resultado).toMatchObject({ total: 20000, comisionMonto: 2000 });
    expect(tx.pedidoDistribuidor.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ detalles: { create: [expect.objectContaining({ cantidad: 250, factorUnidades: 1, precioUnitario: 80, subtotal: 20000 })] } }) }));
    expect(tx.producto.updateMany).not.toHaveBeenCalled();
    await expect(service.crearPedido({ ...datos, items: [{ productoId: 5, cantidad: 1001 }] }, 7, 2, 1, 9)).rejects.toThrow('Existencias insuficientes');
  });

  it('conserva las presentaciones empacadas de productos a granel y acumula el stock con los gramos sueltos', async () => {
    const { tx, service } = escenario();
    tx.producto.findFirst.mockResolvedValue({ id: 5, nombre: 'Chile picoso', precio: 80, ventaGranel: true, stockActual: 700, disponible: true, controlaStock: true });
    tx.productoPresentacion.findFirst.mockResolvedValue({ id: 2, nombre: 'Bolsa 250 g', factorUnidades: 250, precio: 18000 });
    const items = [{ productoId: 5, cantidad: 2, presentacionId: 2 }, { productoId: 5, cantidad: 200 }];
    expect(await service.crearPedido({ ...datos, items }, 7, 2, 1, 9)).toMatchObject({ total: 52000 });
    await expect(service.crearPedido({ ...datos, items: [...items, { productoId: 5, cantidad: 1 }] }, 7, 2, 1, 9)).rejects.toThrow('Existencias insuficientes');
  });

  it('guarda la referencia que pide el cliente y la recupera para la entrega', async () => {
    const { tx, service } = escenario();
    tx.productoCodigoBarras = { findFirst: jest.fn(async ({ where }: any) => where.id === 31 ? { sabor: 'Mango biche' } : null) };
    const items = [{ productoId: 5, cantidad: 2, codigoVarianteId: 31 }, { productoId: 5, cantidad: 1 }];
    await service.crearPedido({ ...datos, items }, 7, 2, 1, 9);
    expect(tx.pedidoDistribuidor.create.mock.calls[0][0].data.detalles.create.map((d: any) => [d.presentacionId, d.presentacionNombre, d.cantidad])).toEqual([[null, 'Mango biche', 2], [null, null, 1]]);
    await expect(service.crearPedido({ ...datos, clave: 'pedido-prueba-2', items: [{ productoId: 5, cantidad: 1, codigoVarianteId: 99 }] }, 7, 2, 1, 9)).rejects.toThrow('ya no está disponible');
    await expect(service.crearPedido({ ...datos, clave: 'pedido-prueba-3', items: [{ productoId: 5, cantidad: 1, codigoVarianteId: 31, presentacionId: 2 }] }, 7, 2, 1, 9)).rejects.toThrow('no válidos');
    const db = { productoCodigoBarras: { findMany: jest.fn(async () => [{ id: 31, productoId: 5, sabor: 'Mango biche' }]) } };
    expect((await conReferencias(db, 1, [{ productoId: 5, presentacionId: null, presentacionNombre: 'Mango biche' }, { productoId: 5, presentacionId: 2, presentacionNombre: 'Bolsa' }, { productoId: 5, presentacionId: null, presentacionNombre: null }])).map(d => d.codigoVarianteId)).toEqual([31, null, null]);
  });

  it('calcula el total y comisión sin descontar inventario ni inventar dinero recibido', async () => {
    const { tx, service } = escenario();
    const resultado = await service.crearPedido(datos, 7, 2, 1, 9);
    expect(resultado.total).toBe(30000);
    // 10% de 30.000 = 3.000
    expect(resultado.comisionMonto).toBe(3000);
    expect(tx.producto.updateMany).not.toHaveBeenCalled();
    expect(tx.movimientoFinanciero.create).not.toHaveBeenCalled();
    expect(tx.auditoria.create).toHaveBeenCalledTimes(2);
  });

  it('rechaza el pedido si no hay existencias suficientes', async () => {
    const { tx, service } = escenario(0);
    await expect(service.crearPedido(datos, 7, 2, 1, 9)).rejects.toThrow(BadRequestException);
    expect(tx.movimientoFinanciero.create).not.toHaveBeenCalled();
  });

  it('rechaza cantidades inválidas antes de tocar la base de datos', async () => {
    const { tx, service } = escenario();
    await expect(service.crearPedido({ items: [{ productoId: 5, cantidad: 0 }] }, 7, 2, 1, 9)).rejects.toThrow(BadRequestException);
    expect(tx.distribuidor.findFirst).not.toHaveBeenCalled();
  });
});

describe('Anular pedido de distribuidor', () => {
  it('no permite anular un pedido que ya fue liquidado', async () => {
    const { tx, service } = escenario();
    tx.pedidoDistribuidor.findFirst.mockResolvedValue({ id: 1, estado: 'ENTREGADO', liquidacionId: 55, detalles: [], distribuidor: { codigo: 'DIST-001' } });
    await expect(service.anular(1, 1, 9)).rejects.toThrow('liquidado');
  });

  it('repone el stock y crea el egreso de reversión al anular', async () => {
    const { tx, service } = escenario();
    tx.pedidoDistribuidor.findFirst.mockResolvedValue({
      id: 1, numero: 'DIST-2-20261010-0001', sucursalId: 2, estado: 'ENTREGADO', liquidacionId: null, total: 30000,
      detalles: [{ productoId: 5, cantidad: 3, factorUnidades: 1, producto: { controlaStock: true } }],
      distribuidor: { codigo: 'DIST-001' },
    });
    await service.anular(1, 1, 9);
    expect(tx.producto.update).toHaveBeenCalledWith({ where: { id: 5 }, data: { stockActual: { increment: 3 } } });
    expect(tx.movimientoFinanciero.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ tipo: 'EGRESO', categoria: 'VENTA', monto: 30000 }) }));
    expect(tx.pedidoDistribuidor.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { estado: 'ANULADO' } });
  });
});

describe('Corrección de pedidos pendientes', () => {
  function pendiente() {
    const caso = escenario();
    const pedido: any = { id: 1, numero: 'DIST-2-1', empresaId: 2, sucursalId: 2, distribuidorId: 7, estado: 'ENTREGADO', liquidacionId: null, total: 30000, comisionPorcentaje: 10, clienteReferencia: 'Cliente', detalles: [{ productoId: 5, presentacionId: null, cantidad: 3, precioUnitario: 10000, factorUnidades: 1 }] };
    const control: any = { modalidad: 'PAGO_ANTES', pedidoCajaId: null, revision: 0 };
    caso.tx.pedidoDistribuidor.findFirst.mockResolvedValue(pedido);
    caso.tx.auditoria.findMany.mockImplementation(async ({ where }) => where.entidad === 'CONTROL_PEDIDO_DISTRIBUIDOR' ? [{ entidadId: 1, detalle: control }] : []);
    caso.tx.auditoria.create.mockImplementation(async ({ data }) => { if (data.entidad === 'CONTROL_PEDIDO_DISTRIBUIDOR') Object.assign(control, data.detalle); });
    caso.tx.pedidoDistribuidor.update.mockImplementation(async ({ data }) => { pedido.total = data.total; return { ...pedido, ...data }; });
    return { ...caso, control, pedido };
  }
  const datos = { modalidad: 'PAGO_ANTES', clave: 'editar-prueba-1', revision: 0, items: [{ productoId: 5, cantidad: 2 }] };
  it('corrige cantidades conservando precios y reintenta sin crear otro pedido', async () => {
    const { service, tx } = pendiente();
    tx.producto.findFirst.mockResolvedValue({ id: 5, nombre: 'Arroz', precio: 12000, disponible: true, controlaStock: true, stockActual: 100 });
    const resultado = await service.editarPedido(1, datos, 7, 2, 2, 9);
    expect(resultado).toMatchObject({ total: 20000, comisionMonto: 2000, revision: 1 });
    await service.editarPedido(1, datos, 7, 2, 2, 9);
    expect(tx.pedidoDistribuidor.update).toHaveBeenCalledTimes(1);
    expect(tx.pedidoDistribuidor.create).not.toHaveBeenCalled();
    expect(tx.producto.update).not.toHaveBeenCalled();
    expect(tx.movimientoFinanciero.create).not.toHaveBeenCalled();
  });
  it('impide sobrescribir una revisión nueva o una entrega confirmada', async () => {
    const { service, tx, control } = pendiente();
    control.revision = 1;
    await expect(service.editarPedido(1, datos, 7, 2, 2, 9)).rejects.toThrow('cambió');
    control.pedidoCajaId = 10;
    await expect(service.editarPedido(1, datos, 7, 2, 2, 9)).rejects.toThrow('pendientes de retiro');
    expect(tx.pedidoDistribuidor.update).not.toHaveBeenCalled();
  });
  it('la búsqueda de edición restringe empresa, sede y dueño', async () => {
    const { service, tx } = pendiente();
    tx.pedidoDistribuidor.findFirst.mockResolvedValue(null);
    await expect(service.editarPedido(1, datos, 7, 2, 2, 9)).rejects.toThrow('no encontrado');
    expect(tx.pedidoDistribuidor.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1, empresaId: 2, distribuidorId: 7, sucursalId: 2 } }));
  });
  it('cancelar antes del retiro deja auditoría sin reponer mercancía que aún no salió', async () => {
    const { service, tx } = pendiente();
    await service.anular(1, 2, 9, 7);
    expect(tx.producto.update).not.toHaveBeenCalled();
    expect(tx.movimientoFinanciero.create).not.toHaveBeenCalled();
    expect(tx.auditoria.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ accion: 'ANULAR', entidadId: 1 }) }));
  });
});

describe('Cliente registrado del pedido del distribuidor',()=>{
 it('guarda el cliente por su ID y conserva el dueño de la comisión',async()=>{
  const {service,tx}=escenario();tx.cliente={findFirst:jest.fn().mockResolvedValue({id:45})};
  const r=await service.crearPedido({modalidad:'PAGO_ANTES',clave:'pedido-cliente-01',clienteId:45,clienteReferencia:'Cliente de prueba',items:[{productoId:5,cantidad:3}]},7,2,1,9);
  expect(r.clienteId).toBe(45);
  expect(tx.pedidoDistribuidor.create.mock.calls[0][0].data).toMatchObject({distribuidorId:7,comisionMonto:3000});
  expect(tx.auditoria.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({entidad:'CONTROL_PEDIDO_DISTRIBUIDOR',detalle:expect.objectContaining({clienteId:45})})}));
 });
 it('rechaza vincular otro cliente sin disponibilidad en la empresa',async()=>{
  const {service,tx}=escenario();tx.cliente={findFirst:jest.fn().mockResolvedValue(null)};
  await expect(service.crearPedido({modalidad:'PAGO_ANTES',clave:'pedido-cliente-02',clienteId:45,items:[{productoId:5,cantidad:3}]},7,2,1,9)).rejects.toThrow('cliente activo');
  expect(tx.pedidoDistribuidor.create).not.toHaveBeenCalled();
 });
});
