import { ProductosService } from '../productos/productos.service';
import { BadRequestException } from '@nestjs/common';
import { PedidosService } from './pedidos.service';

function escenario(tipoNegocio: 'RESTAURANTE' | 'SUPERMERCADO', stockActualizado = 1, ajustes?: any) {
  const db: any = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([]),
    empresa: { findFirst: jest.fn().mockResolvedValue({ id: 1, activo: true, tipoNegocio, fidelizacionConfig: {} }) },
    caja: { findFirst: jest.fn().mockResolvedValue({ id: 4, usuarioId: 3, usuario: { id: 3, nombre: 'Cajero' } }) },
    usuario: { findUnique: jest.fn().mockResolvedValue({ nombre: 'Cajero', rol: 'CAJERO' }) },
    sucursal: { findFirst: jest.fn().mockResolvedValue({ id: 2, empresaId: 1 }) },
    producto: {
      findFirst: jest.fn().mockResolvedValue({ id: 5, nombre: 'Arroz', precio: 10000, disponible: true, activo: true, controlaStock: true, ingredientes: [], adicionales: [] }),
      updateMany: jest.fn().mockResolvedValue({ count: stockActualizado }),
    },
    productoCodigoBarras: { findFirst: jest.fn().mockResolvedValue(null) },
    pedido: {
      count: jest.fn().mockResolvedValue(0),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockImplementation(async ({ data }) => ({ id: 8, numero: data.numero, estado: data.estado, total: data.total, sucursalId: 2 })),
    },
    movimientoFinanciero: { create: jest.fn().mockResolvedValue({ id: 1 }) },
  };
  const service = new PedidosService({} as any, { emitir: jest.fn() } as any, { enviarAlerta: jest.fn().mockResolvedValue(undefined) } as any, undefined, undefined, ajustes);
  return { db, service };
}

describe('Pedidos comerciales', () => {
  const venta = { sucursalId: 2, metodoPago: 'EFECTIVO', items: [{ productoId: 5, cantidad: 2 }] };

  it('ofrece extras globales del Trailer aunque el producto tenga otros asociados y descuenta gramos', async () => {
    const { db, service } = escenario('RESTAURANTE');
    const queso = { id: 9, nombre: 'Queso', precio: 2000, ingredienteId: 40, cantidad: 30, ingrediente: { id: 40, activo: true, costoUnitario: 20 }, activo: true, disponible: true };
    db.producto.findFirst.mockResolvedValue({ id: 5, nombre: 'Hamburguesa', categoria: { nombre: 'Plancha' }, precio: 10000, disponible: true, ingredientes: [], aceptaAdicionales: false, adicionales: [{ adicional: { id: 8, activo: true, disponible: true } }] });
    db.adicional = { findMany: jest.fn().mockResolvedValue([queso]) }; db.ingrediente = { update: jest.fn() };
    await service.crearEnTransaccion({ ...venta, items: [{ productoId: 5, cantidad: 2, adicionales: [{ adicionalId: 9, cantidad: 2 }] }] }, 3, 1, db);
    const data = db.pedido.create.mock.calls[0][0].data;
    expect(Number(data.total)).toBe(28000);
    expect(data.consumoInventario).toContainEqual({ tipo: 'INGREDIENTE', id: 40, cantidad: 120 });
    expect(db.adicional.findMany.mock.calls[0][0].where).toMatchObject({ empresaId: 1, empaqueParaLlevar: false });
  });

  it.each([
    { nombre: 'Coca Cola personal', categoria: { nombre: 'Otros' } },
    { nombre: 'Personal 250 ml', categoria: { nombre: 'Personales', categoriaPadre: { nombre: 'Bebidas' } } },
  ])('rechaza extras en bebidas del Trailer también desde la API: $nombre', async producto => {
    const { db, service } = escenario('RESTAURANTE');
    db.producto.findFirst.mockResolvedValue({ ...producto, id: 5, precio: 1000, disponible: true, ingredientes: [], adicionales: [], aceptaAdicionales: true });
    await expect(service.crearEnTransaccion({ ...venta, items: [{ productoId: 5, cantidad: 1, adicionales: [{ adicionalId: 9 }] }] }, 3, 1, db)).rejects.toThrow('no está disponible');
    expect(db.pedido.create).not.toHaveBeenCalled();
  });

  it('no vende adicionales pendientes de gramaje ni ingredientes desactivados', async () => {
    const { db, service } = escenario('RESTAURANTE');
    db.producto.findFirst.mockResolvedValue({ id: 5, nombre: 'Perro', precio: 10000, disponible: true, ingredientes: [], adicionales: [] });
    db.adicional = { findMany: jest.fn().mockResolvedValue([{ id: 9, ingredienteId: 40, cantidad: null, disponible: true }]) };
    await expect(service.crearEnTransaccion({ ...venta, items: [{ productoId: 5, cantidad: 1, adicionales: [{ adicionalId: 9 }] }] }, 3, 1, db)).rejects.toThrow('no está disponible');
  });

  it.each(['AQUI', 'PARA_LLEVAR'])('guarda y descuenta el empaque real de dos hamburguesas %s', async tipoConsumo => {
    const { db, service } = escenario('RESTAURANTE');
    const bolsa = { id: 21, nombre: 'Bolsita metalizada', costoUnitario: 100 };
    const porta = { id: 22, nombre: 'Porta hamburguesa', costoUnitario: 300 };
    const adicional = { id: 7, nombre: 'Empaque', precio: 0, ingredienteId: 22, cantidad: 1, activo: true, disponible: true, empaqueParaLlevar: true, ingrediente: porta };
    db.producto.findFirst.mockResolvedValue({ id: 5, nombre: 'Hamburguesa', precio: 10000, disponible: true, activo: true, ingredientes: [{ ingredienteId: 21, ingrediente: bolsa, cantidad: 1 }], adicionales: [{ adicional }] });
    db.ingrediente = { update: jest.fn() };
    await service.crearEnTransaccion({ ...venta, items: [{ productoId: 5, cantidad: 2, tipoConsumo }] }, 3, 1, db);
    const data = db.pedido.create.mock.calls[0][0].data;
    expect(data.consumoInventario).toEqual(tipoConsumo === 'AQUI'
      ? [{ tipo: 'INGREDIENTE', id: 21, cantidad: 2 }]
      : [{ tipo: 'INGREDIENTE', id: 21, cantidad: 2 }, { tipo: 'INGREDIENTE', id: 22, cantidad: 2 }]);
    expect(Number(data.costoVentaHistorico)).toBe(tipoConsumo === 'AQUI' ? 200 : 800);
    expect(db.ingrediente.update).toHaveBeenCalledTimes(tipoConsumo === 'AQUI' ? 1 : 2);
    expect(data.detalles.create[0].observacion).toContain(tipoConsumo === 'AQUI' ? 'Comer aquí' : 'Para llevar');
  });

  it('entrega crédito, descuenta existencias y registra cartera sin inventar efectivo', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    db.cliente = { findFirst: jest.fn().mockResolvedValue({ id: 9, nombre: 'Cliente' }), update: jest.fn() };
    db.cuentaAdministrativa = { create: jest.fn() };
    await service.crearEnTransaccion({ ...venta, clienteId: 9, condicionPago: 'CREDITO', pagos: [], cambio: 0, claveIdempotencia: 'credito-1', vencimientoCredito: '2099-01-01' }, 3, 1, db);
    expect(db.producto.updateMany).toHaveBeenCalled();
    expect(db.cuentaAdministrativa.create).toHaveBeenCalledWith({ data: expect.objectContaining({ empresaId: 1, sucursalId: 2, pedidoId: 8, tipo: 'COBRAR', monto: 20000, saldo: 20000 }) });
    expect(db.movimientoFinanciero.create).not.toHaveBeenCalled();
    expect(db.cliente.update).not.toHaveBeenCalled();
    expect(db.pedido.create.mock.calls[0][0].data).toMatchObject({ metodoPago: 'CREDITO', puntosGanados: 0, pagos: { create: [] } });
  });

  it('rechaza crédito sin cliente antes de entregar mercancía', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    await expect(service.crearEnTransaccion({ ...venta, condicionPago: 'CREDITO', claveIdempotencia: 'credito-2', vencimientoCredito: '2099-01-01' }, 3, 1, db)).rejects.toThrow('requiere cliente');
    expect(db.producto.updateMany).not.toHaveBeenCalled();
  });

  it('cobra Nequi y efectivo y deja únicamente el restante en cartera', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    db.producto.findFirst.mockResolvedValue({ id:5,nombre:'Mercancía',precio:172000,disponible:true,controlaStock:true,ingredientes:[],adicionales:[] });
    db.cliente={findFirst:jest.fn().mockResolvedValue({id:9}),update:jest.fn()};
    db.cuentaAdministrativa={create:jest.fn().mockImplementation(({data})=>({id:21,...data}))};
    db.movimientoFinanciero.create.mockResolvedValue({id:40});
    db.abonoAdministrativo={create:jest.fn()};db.operacionVentaCaja={create:jest.fn().mockResolvedValue({id:50})};db.auditoria={create:jest.fn()};
    const pagos=[{metodoPago:'NEQUI',monto:31400},{metodoPago:'EFECTIVO',monto:90600}];
    const r=await service.crearEnTransaccion({...venta,items:[{productoId:5,cantidad:1}],clienteId:9,condicionPago:'CREDITO',pagos,claveIdempotencia:'parcial-1',vencimientoCredito:'2099-01-01'},3,1,db);
    expect(db.cuentaAdministrativa.create).toHaveBeenCalledWith({data:expect.objectContaining({monto:172000,saldo:50000})});
    expect(db.abonoAdministrativo.create).toHaveBeenCalledTimes(2);expect(db.operacionVentaCaja.create).toHaveBeenCalledTimes(2);
    expect(db.movimientoFinanciero.create.mock.calls.map(c=>c[0].data.monto)).toEqual([31400,90600]);
    expect(db.pedido.create.mock.calls[0][0].data.pagos.create).toEqual([]);
    expect(r).toMatchObject({cuentaCredito:{saldo:50000},abonosCredito:pagos});
  });

  it('entrega la venta comercial y descuenta dos unidades de stock', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    const resultado = await service.crearEnTransaccion(venta, 3, 1, db);
    expect(resultado.estado).toBe('ENTREGADO');
    expect(db.producto.updateMany).toHaveBeenCalledWith({
      where: { id: 5, empresaId: 1, stockActual: { gte: 2 } },
      data: { stockActual: { decrement: 2 } },
    });
    expect(db.movimientoFinanciero.create).toHaveBeenCalledTimes(1);
  });

  it('guarda como Unidad la venta base de productos con presentaciones', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    db.producto.findFirst.mockResolvedValue({
      id: 5, nombre: 'Dulce', precio: 1000, disponible: true, activo: true,
      controlaStock: true, ingredientes: [], adicionales: [], presentaciones: [{ id: 9 }],
    });
    await service.crearEnTransaccion(venta, 3, 1, db);

    const detalles = db.pedido.create.mock.calls[0][0].data.detalles.create;
    expect(detalles[0]).toEqual(expect.objectContaining({
      presentacionId: null,
      presentacionNombre: 'Unidad',
      factorUnidades: 1,
    }));
  });

  it('rechaza stock insuficiente antes de registrar el ingreso', async () => {
    const { db, service } = escenario('SUPERMERCADO', 0);
    await expect(service.crearEnTransaccion(venta, 3, 1, db)).rejects.toThrow(BadRequestException);
    expect(db.movimientoFinanciero.create).not.toHaveBeenCalled();
  });

  it('registra el sabor escaneado en la venta y comparte el inventario del producto', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    db.productoCodigoBarras.findFirst.mockResolvedValue({ sabor: 'Mango' });
    await service.crearEnTransaccion({
      sucursalId: 2,
      metodoPago: 'EFECTIVO',
      items: [{ productoId: 5, codigoVarianteId: 12, cantidad: 1 }],
    }, 3, 1, db);

    const detalles = db.pedido.create.mock.calls[0][0].data.detalles.create;
    expect(detalles[0]).toEqual(expect.objectContaining({ productoId: 5, varianteSabor: 'Mango', precioUnitario: 10000 }));
    expect(db.producto.updateMany).toHaveBeenCalledWith({
      where: { id: 5, empresaId: 1, stockActual: { gte: 1 } },
      data: { stockActual: { decrement: 1 } },
    });
  });

  it('rechaza una variante que no pertenece al producto y empresa de la venta', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    await expect(service.crearEnTransaccion({
      sucursalId: 2,
      metodoPago: 'EFECTIVO',
      items: [{ productoId: 5, codigoVarianteId: 12, cantidad: 1 }],
    }, 3, 1, db)).rejects.toThrow('El sabor seleccionado no está disponible');

    expect(db.productoCodigoBarras.findFirst).toHaveBeenCalledWith({
      where: { id: 12, empresaId: 1, productoId: 5 },
      select: { sabor: true },
    });
    expect(db.pedido.create).not.toHaveBeenCalled();
  });

  it('mantiene el estado de cocina para restaurantes', async () => {
    const { db, service } = escenario('RESTAURANTE');
    const resultado = await service.crearEnTransaccion(venta, 3, 1, db);
    expect(resultado.estado).toBe('PENDIENTE');
  });
});

describe('Idempotencia (reintento de venta guardada offline)', () => {
  it('no devuelve una venta de otra empresa aunque conozcan su clave', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    db.pedido.findUnique.mockResolvedValue({ id: 77, sucursalId: 22 });
    db.sucursal.findFirst.mockResolvedValue(null);
    await expect(service.crearEnTransaccion({ claveIdempotencia: 'ajena' }, 3, 1, db)).rejects.toThrow('no está disponible');
    expect(db.pedido.create).not.toHaveBeenCalled();
  });
  it('devuelve la venta ya existente sin crear otra ni volver a descontar stock', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    const yaExistente = { id: 8, numero: 'PED-2-existente', claveIdempotencia: 'abc-123' };
    db.pedido.findUnique.mockResolvedValue(yaExistente);
    const ventaConClave = { sucursalId: 2, metodoPago: 'EFECTIVO', items: [{ productoId: 5, cantidad: 2 }], claveIdempotencia: 'abc-123' };
    const resultado = await service.crearEnTransaccion(ventaConClave, 3, 1, db);
    expect(resultado).toBe(yaExistente);
    expect(db.pedido.create).not.toHaveBeenCalled();
    expect(db.producto.updateMany).not.toHaveBeenCalled();
  });

  it('crea la venta normalmente la primera vez, guardando la clave', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    const ventaConClave = { sucursalId: 2, metodoPago: 'EFECTIVO', items: [{ productoId: 5, cantidad: 2 }], claveIdempotencia: 'nueva-456' };
    await service.crearEnTransaccion(ventaConClave, 3, 1, db);
    expect(db.pedido.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ claveIdempotencia: 'nueva-456' }) }));
  });
});

describe('Combos/canastas', () => {
  it('vender un combo descuenta el stock de cada componente, no el del combo', async () => {
    const { db, service } = escenario('SUPERMERCADO');
    db.producto.findFirst.mockResolvedValue({
      id: 9, nombre: 'Canasta básica', precio: 25000, disponible: true, activo: true,
      controlaStock: false, esCombo: true, ingredientes: [], adicionales: [],
    });
    db.comboComponente = {
      findMany: jest.fn().mockResolvedValue([
        { productoId: 10, cantidad: 2, producto: { id: 10, nombre: 'Tomate', controlaStock: true } },
        { productoId: 11, cantidad: 1, producto: { id: 11, nombre: 'Cebolla', controlaStock: true } },
      ]),
    };
    const ventaCombo = { sucursalId: 2, metodoPago: 'EFECTIVO', items: [{ productoId: 9, cantidad: 3 }] };
    await service.crearEnTransaccion(ventaCombo, 3, 1, db);
    expect(db.comboComponente.findMany).toHaveBeenCalledWith({ where: { comboId: 9, producto: { empresaId: 1 } }, include: { producto: true } });
    // 3 canastas × 2 tomates cada una = 6; 3 canastas × 1 cebolla cada una = 3
    expect(db.producto.updateMany).toHaveBeenCalledWith({
      where: { id: 10, empresaId: 1, stockActual: { gte: 6 } },
      data: { stockActual: { decrement: 6 } },
    });
    expect(db.producto.updateMany).toHaveBeenCalledWith({
      where: { id: 11, empresaId: 1, stockActual: { gte: 3 } },
      data: { stockActual: { decrement: 3 } },
    });
    expect(db.producto.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ id: 9 }) }));
  });

  it('rechaza la venta si un componente del combo no tiene existencias', async () => {
    const { db, service } = escenario('SUPERMERCADO', 0);
    db.producto.findFirst.mockResolvedValue({
      id: 9, nombre: 'Canasta básica', precio: 25000, disponible: true, activo: true,
      controlaStock: false, esCombo: true, ingredientes: [], adicionales: [],
    });
    db.comboComponente = {
      findMany: jest.fn().mockResolvedValue([
        { productoId: 10, cantidad: 2, producto: { id: 10, nombre: 'Tomate', controlaStock: true } },
      ]),
    };
    const ventaCombo = { sucursalId: 2, metodoPago: 'EFECTIVO', items: [{ productoId: 9, cantidad: 1 }] };
    await expect(service.crearEnTransaccion(ventaCombo, 3, 1, db)).rejects.toThrow('Tomate');
  });
});


describe('Existencias pendientes únicamente en mostrador', () => {
  const venta = { sucursalId: 2, metodoPago: 'EFECTIVO', items: [{ productoId: 5, cantidad: 3 }] };
  const config = (activo = true) => ({ leer: jest.fn().mockResolvedValue({ activo }), guardar: jest.fn() });
  it('vende tres desde cero y una entrada de diez deja siete sin duplicar venta ni cobro', async () => {
    const ajustes = config(); const { db, service } = escenario('SUPERMERCADO', 1, ajustes);
    const producto = { id: 5, empresaId: 1, nombre: 'Mercancía', precio: 10000, costo: 6000, stockActual: 0, controlaStock: true, activo: true, disponible: true, ingredientes: [], adicionales: [] };
    db.producto.findFirst.mockImplementation(async () => ({ ...producto }));
    db.producto.updateMany.mockImplementation(async ({ where, data }: any) => {
      if (producto.stockActual < where.stockActual.gte) return { count: 0 };
      producto.stockActual -= data.stockActual.decrement; return { count: 1 };
    });
    await service.crearEnTransaccion(venta, 3, 1, db, 0, undefined, { ventaMostrador: true });
    expect(producto.stockActual).toBe(-3);
    expect(db.pedido.create.mock.calls[0][0].data.consumoInventario).toContainEqual({ tipo: 'PRODUCTO', id: 5, cantidad: 3 });
    expect(ajustes.leer).toHaveBeenCalledWith(1, 2, 'venta-stock-pendiente', { activo: false });
    expect(db.pedido.create.mock.calls[0][0].data.costoVentaHistorico).toBe(18000);
    const cobros = db.movimientoFinanciero.create.mock.calls.length;
    db.$queryRaw = jest.fn(); db.$transaction = jest.fn(fn => fn(db));
    db.producto.update = jest.fn(async ({ data }: any) => Object.assign(producto, data)); db.movimientoInventario = { create: jest.fn() };
    const inventario = new ProductosService(db, {} as any);
    expect(await inventario.ajustarStock(5, { tipo: 'ENTRADA', cantidad: 1 }, 3, 1)).toMatchObject({ stockAnterior: -3, stockNuevo: -2 });
    expect(await inventario.ajustarStock(5, { tipo: 'ENTRADA', cantidad: 9 }, 3, 1)).toMatchObject({ stockAnterior: -2, stockNuevo: 7 });
    expect(db.pedido.create).toHaveBeenCalledTimes(1); expect(db.movimientoFinanciero.create).toHaveBeenCalledTimes(cobros);
  });
  it.each([undefined, { entregado: true }])('no permite negativos a otros canales: %p', async opciones => {
    const ajustes = config(); const { db, service } = escenario('SUPERMERCADO', 0, ajustes);
    await expect(service.crearEnTransaccion(venta, 3, 1, db, 0, undefined, opciones)).rejects.toThrow('Existencias insuficientes');
    expect(ajustes.leer).not.toHaveBeenCalled(); expect(db.pedido.create).not.toHaveBeenCalled();
  });
  it('el contexto de distribuidor conserva el control normal aunque el navegador lo solicite', async () => {
    const { db, service } = escenario('SUPERMERCADO', 0, config());
    await expect(service.crearEnTransaccion({ ...venta, ventaMostrador: true }, 3, 1, db, 0, { precios: { '5:0': 10000 }, factores: { '5:0': 1 } }, { ventaMostrador: true })).rejects.toThrow('Existencias insuficientes');
  });
  it('usa unidades base para productos pesados y no desborda el entero', async () => {
    const { db, service } = escenario('SUPERMERCADO', 1, config());
    await service.crearEnTransaccion({ ...venta, items: [{ productoId: 5, cantidad: 250 }] }, 3, 1, db, 0, undefined, { ventaMostrador: true });
    expect(db.producto.updateMany).toHaveBeenCalledWith({ where: { id: 5, empresaId: 1, stockActual: { gte: -9999749 } }, data: { stockActual: { decrement: 250 } } });
  });
  it('aplica el descuento a los componentes del combo y no al combo', async () => {
    const { db, service } = escenario('SUPERMERCADO', 1, config());
    db.producto.findFirst.mockResolvedValue({ id: 9, nombre: 'Canasta', precio: 10000, disponible: true, esCombo: true, controlaStock: false, ingredientes: [], adicionales: [] });
    db.comboComponente = { findMany: jest.fn().mockResolvedValue([{ productoId: 10, cantidad: 2, producto: { id: 10, nombre: 'Tomate', controlaStock: true } }]) };
    await service.crearEnTransaccion({ ...venta, items: [{ productoId: 9, cantidad: 3 }] }, 3, 1, db, 0, undefined, { ventaMostrador: true });
    expect(db.producto.updateMany).toHaveBeenCalledWith({ where: { id: 10, empresaId: 1, stockActual: { gte: -9999993 } }, data: { stockActual: { decrement: 6 } } });
  });
  it('sin habilitación de la sede conserva el bloqueo', async () => {
    const { db, service } = escenario('SUPERMERCADO', 0, config(false));
    await expect(service.crearEnTransaccion(venta, 3, 1, db, 0, undefined, { ventaMostrador: true })).rejects.toThrow('Existencias insuficientes');
  });
  it('la entrada POS real establece el contexto desde el servidor', async () => {
    const { service } = escenario('SUPERMERCADO');
    (service as any).prisma = { $transaction: jest.fn(fn => fn({ pedido: { findUnique: jest.fn().mockResolvedValue({ id: 8 }) } })) };
    const crear = jest.spyOn(service, 'crearEnTransaccion').mockResolvedValue({ id: 8, sucursalId: 2 } as any);
    await service.crearPedido(venta, 3, 1);
    expect(crear.mock.calls[0][6]).toMatchObject({ ventaMostrador: true });
  });
});

describe('Stock de sabores en caja',()=>{
 const venta={sucursalId:2,metodoPago:'EFECTIVO',items:[{productoId:5,cantidad:2}]};
 it('conserva el descuento de referencia en el historial para reponerlo al devolver',async()=>{
  const {db,service}=escenario('SUPERMERCADO');
  const existencias={leer:jest.fn().mockResolvedValue([{productoId:5,referenciaId:11,cantidad:2,reservada:0}]),consumir:jest.fn()};
  (service as any).existenciasReferencias=existencias;
  db.productoCodigoBarras.findFirst.mockResolvedValue({sabor:'Pollo'});
  await service.crearEnTransaccion({...venta,items:[{productoId:5,cantidad:1,codigoVarianteId:11}]},3,1,db);
  expect(existencias.consumir).toHaveBeenCalledWith(db,1,11,1);
  expect(db.pedido.create.mock.calls[0][0].data.consumoInventario).toContainEqual({tipo:'REFERENCIA',id:11,cantidad:1});
 });
 it('no permite vender sin identificar el sabor cuando ya se repartieron existencias',async()=>{
  const {db,service}=escenario('SUPERMERCADO');
  (service as any).existenciasReferencias={leer:jest.fn().mockResolvedValue([{productoId:5,referenciaId:11,cantidad:2,reservada:0}])};
  await expect(service.crearEnTransaccion(venta,3,1,db)).rejects.toThrow('Selecciona una referencia');
  expect(db.pedido.create).not.toHaveBeenCalled();
 });
});

describe('Hora feliz en la venta', () => {
  const venta = { sucursalId: 2, metodoPago: 'EFECTIVO', items: [{ productoId: 5, cantidad: 2 }] };
  // Regla de un minuto justo en el momento enviado por el POS (hora de Bogotá).
  const momento = new Date(Date.now() - 60000);
  const hhmm = (f: Date) => new Date(f.getTime() - 5 * 3600000).toISOString().slice(11, 16);
  const reglas = [{ id: 'r', nombre: 'Tarde', activa: true, dias: [0, 1, 2, 3, 4, 5, 6], desde: hhmm(momento), hasta: hhmm(new Date(momento.getTime() + 60000)), porcentaje: 25, categorias: [] }];
  const ajustes = { leer: jest.fn().mockResolvedValue({ reglas }) };
  const total = (db: any) => Number(db.pedido.create.mock.calls[0][0].data.total);

  it('cobra el precio rebajado en caja de restaurante con la hora enviada por el POS', async () => {
    const { db, service } = escenario('RESTAURANTE', 1, ajustes);
    await service.crearEnTransaccion({ ...venta, momentoVenta: momento.toISOString() }, 3, 1, db, 0, undefined, { ventaMostrador: true });
    expect(total(db)).toBe(15000);
    expect(db.pedido.create.mock.calls[0][0].data.detalles.create[0].precioUnitario).toBe(7500);
  });
  it('no la aplica fuera de caja, en comercios ni con una hora de más de 24 h', async () => {
    for (const [tipo, datos, opciones] of [
      ['RESTAURANTE', { ...venta, momentoVenta: momento.toISOString() }, {}],
      ['SUPERMERCADO', { ...venta, momentoVenta: momento.toISOString() }, { ventaMostrador: true }],
      ['RESTAURANTE', { ...venta, momentoVenta: new Date(momento.getTime() - 2 * 86400000).toISOString() }, { ventaMostrador: true }],
    ] as const) {
      const { db, service } = escenario(tipo, 1, ajustes);
      await service.crearEnTransaccion(datos, 3, 1, db, 0, undefined, opciones);
      expect(total(db)).toBe(20000);
    }
  });
});

describe('Venta pagada con tarjeta de regalo', () => {
  const venta = { sucursalId: 2, items: [{ productoId: 5, cantidad: 2 }] };
  function conTarjetas() {
    const base = escenario('RESTAURANTE');
    const tarjetas = { redimir: jest.fn().mockResolvedValue(undefined) };
    const service = new PedidosService({} as any, { emitir: jest.fn() } as any, { enviarAlerta: jest.fn().mockResolvedValue(undefined) } as any, undefined, undefined, undefined, undefined, tarjetas as any);
    return { db: base.db, service, tarjetas };
  }
  it('descuenta de la tarjeta la parte pagada con ella', async () => {
    const { db, service, tarjetas } = conTarjetas();
    await service.crearEnTransaccion({ ...venta, pagos: [{ metodoPago: 'TARJETA_REGALO', monto: 15000 }, { metodoPago: 'EFECTIVO', monto: 5000 }], tarjetaRegalo: 'abcd-efgh' }, 3, 1, db, 0, undefined, { ventaMostrador: true });
    expect(db.pedido.create.mock.calls[0][0].data.metodoPago).toBe('MIXTO');
    expect(tarjetas.redimir).toHaveBeenCalledWith(db, 1, expect.objectContaining({ id: 8 }), 'abcd-efgh', 15000, 3);
  });
  it('exige el código, no da cambio y no se acepta fuera de caja', async () => {
    const { db, service, tarjetas } = conTarjetas();
    await expect(service.crearEnTransaccion({ ...venta, metodoPago: 'TARJETA_REGALO' }, 3, 1, db, 0, undefined, { ventaMostrador: true })).rejects.toThrow('código');
    await expect(service.crearEnTransaccion({ ...venta, metodoPago: 'TARJETA_REGALO', tarjetaRegalo: 'ABCD-EFGH', cambio: 1000 }, 3, 1, db, 0, undefined, { ventaMostrador: true })).rejects.toThrow('no da cambio');
    await expect(service.crearEnTransaccion({ ...venta, metodoPago: 'TARJETA_REGALO', tarjetaRegalo: 'ABCD-EFGH' }, 3, 1, db)).rejects.toThrow('Medio de pago no válido');
    expect(tarjetas.redimir).not.toHaveBeenCalled();
    expect(db.pedido.create).not.toHaveBeenCalled();
  });
});
