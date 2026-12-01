import { PedidosDistribuidorService } from './pedidos-distribuidor.service';
function escenario(modalidad:string){
  const control:any={modalidad,pedidoCajaId:null};
  const p={id:1,numero:'DIST-2-1',empresaId:2,sucursalId:2,distribuidorId:7,total:30000,estado:'ENTREGADO',clienteReferencia:'Cliente',detalles:[{productoId:5,presentacionId:null,cantidad:3,factorUnidades:1,precioUnitario:10000}],distribuidor:{codigo:'D7',nombre:'Persona',activo:true,sucursalId:2}};
  const tx:any={$executeRaw:jest.fn(),pedidoDistribuidor:{findFirst:jest.fn().mockResolvedValue(p)},auditoria:{findMany:jest.fn().mockImplementation(()=>[{entidadId:1,detalle:control}]),create:jest.fn()},cliente:{upsert:jest.fn().mockResolvedValue({id:99,activo:true})},pedido:{findFirst:jest.fn().mockResolvedValue({id:10,numero:'PED-2-1',cuentaCredito:{saldo:0}})}};
  const pos:any={crearEnTransaccion:jest.fn().mockResolvedValue({id:10,numero:'PED-2-1',total:30000,cuentaCredito:{saldo:30000}})};
  return {control,tx,pos,service:new PedidosDistribuidorService({$transaction:jest.fn(fn=>fn(tx))} as any,pos)};
}
const actor={id:3,empresaId:2,sucursalId:2,rol:'CAJERO'};
describe('Entrega de distribuidor a cargo de caja',()=>{
  it.each(['PAGO_ANTES','COBRO_POSTERIOR'])('calcula comisión sobre el total descontado en %s y no descuenta dos veces al reintentar', async modalidad => {
    const { service, tx, pos, control } = escenario(modalidad);
    const pedido = await tx.pedidoDistribuidor.findFirst();
    pedido.comisionPorcentaje = 10;
    tx.pedidoDistribuidor.update = jest.fn().mockImplementation(({ data }) => { Object.assign(pedido, data); return pedido; });
    tx.auditoria.create.mockImplementation(({ data }) => { Object.assign(control, data.detalle); });
    pos.crearEnTransaccion.mockResolvedValue({ id: 10, numero: 'PED-2-1', total: 27000, cuentaCredito: { saldo: modalidad === 'COBRO_POSTERIOR' ? 27000 : 0 } });
    const datos = { clave: 'entrega-descuento', descuento: 3000, ...(modalidad === 'COBRO_POSTERIOR' ? { condicionPago: 'CREDITO', vencimientoCredito: '2099-01-01' } : { pagos: [{ metodoPago: 'EFECTIVO', monto: 27000 }] }) };
    await service.entregar(1, datos, actor);
    expect(pos.crearEnTransaccion).toHaveBeenCalledWith(expect.objectContaining({ descuento: 3000 }), 3, 2, tx, 0, expect.anything());
    expect(tx.pedidoDistribuidor.update).toHaveBeenCalledWith({ where: { id: 1 }, data: { total: 27000, comisionMonto: 2700 } });
    expect(control).toMatchObject({ totalAntesDescuento: 30000, descuento: 3000 });
    await service.entregar(1, datos, actor);
    expect(pos.crearEnTransaccion).toHaveBeenCalledTimes(1);
    expect(tx.pedidoDistribuidor.update).toHaveBeenCalledTimes(1);
    await expect(service.entregar(1, { ...datos, descuento: 2000 }, actor)).rejects.toThrow('ya fue entregado');
  });
  it.each([-1, 30000, 31000, NaN, 0.005, '3000'])('rechaza descuento inválido %s antes de crear la venta', async descuento => {
    const { service, pos } = escenario('PAGO_ANTES');
    await expect(service.entregar(1, { clave: 'descuento-invalido', descuento, pagos: [{ metodoPago: 'EFECTIVO', monto: 30000 }] }, actor)).rejects.toThrow();
    expect(pos.crearEnTransaccion).not.toHaveBeenCalled();
  });
  it('entrega el peso en gramos al POS, con su precio y factor base sin convertirlo a paquetes', async () => {
    const { service, tx, pos } = escenario('PAGO_ANTES');
    const pedido = await tx.pedidoDistribuidor.findFirst();
    pedido.total = 20000;
    pedido.detalles = [{ productoId: 5, presentacionId: null, cantidad: 250, factorUnidades: 1, precioUnitario: 80 }];
    pos.crearEnTransaccion.mockResolvedValue({ id: 10, numero: 'PED-2-1', total: 20000 });
    await service.entregar(1, { clave: 'entrega-granel', pagos: [{ metodoPago: 'EFECTIVO', monto: 20000 }] }, actor);
    expect(pos.crearEnTransaccion).toHaveBeenCalledWith(expect.objectContaining({ items: [{ productoId: 5, presentacionId: null, cantidad: 250 }] }), 3, 2, tx, 0, { precios: { '5:0': 80 }, factores: { '5:0': 1 } });
  });
  it('exige revisar una corrección posterior a la apertura del cobro', async () => {
    const { service, pos, control } = escenario('PAGO_ANTES');
    control.revision = 1;
    await expect(service.entregar(1, { clave: 'entrega-vieja', revision: 0, pagos: [{ metodoPago: 'EFECTIVO', monto: 30000 }] }, actor)).rejects.toThrow('modificó');
    expect(pos.crearEnTransaccion).not.toHaveBeenCalled();
  });
  it('no permite retirar con deuda en la modalidad de pago anticipado',async()=>{
    const {service,pos}=escenario('PAGO_ANTES');await expect(service.entregar(1,{clave:'entrega-1',condicionPago:'CREDITO'},actor)).rejects.toThrow('pago completo');expect(pos.crearEnTransaccion).not.toHaveBeenCalled();
  });
  it('genera una sola venta de crédito al responsable, usando precios y unidades del pedido',async()=>{
    const {service,tx,pos}=escenario('COBRO_POSTERIOR');const r=await service.entregar(1,{clave:'entrega-2',condicionPago:'CREDITO',vencimientoCredito:'2099-01-01',pagos:[]},actor);
    expect(r).toMatchObject({pedidoCajaId:10,saldoPendiente:30000});
    expect(pos.crearEnTransaccion).toHaveBeenCalledWith(expect.objectContaining({clienteId:99,condicionPago:'CREDITO',items:[{productoId:5,presentacionId:null,cantidad:3}]}),3,2,tx,0,{precios:{'5:0':10000},factores:{'5:0':1}});
    expect(tx.auditoria.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({accion:'ENTREGAR',detalle:expect.objectContaining({pedidoCajaId:10,claveEntrega:'entrega-2'})})}));
  });
  it('reintentar una entrega confirmada no vuelve a descontar ni cobrar',async()=>{
    const {service,pos,control}=escenario('PAGO_ANTES');const datos={clave:'entrega-3',pagos:[{metodoPago:'EFECTIVO',monto:30000}]};Object.assign(control,{pedidoCajaId:10,claveEntrega:datos.clave,solicitudEntrega:JSON.stringify({pagos:datos.pagos,condicionPago:'CONTADO',vencimientoCredito:null,cambio:0})});
    expect(await service.entregar(1,datos,actor)).toMatchObject({pedidoCajaId:10,saldoPendiente:0});expect(pos.crearEnTransaccion).not.toHaveBeenCalled();
  });
});

describe('Crédito al cliente sin perder el distribuidor', () => {
  const datos = { clave: 'entrega-cliente-01', clienteId: 45, responsableCredito: 'CLIENTE', condicionPago: 'CREDITO', vencimientoCredito: '2099-01-01', pagos: [] };
  it.each(['PAGO_ANTES','COBRO_POSTERIOR'])('crea crédito al cliente real y conserva al distribuidor en %s', async modalidad => {
    const { service, tx, pos } = escenario(modalidad);
    tx.cliente.findFirst = jest.fn().mockResolvedValue({ id:45,activo:true });
    await service.entregar(1,datos,actor);
    expect(tx.cliente.findFirst).toHaveBeenCalledWith({where:{id:45,empresaId:2,activo:true}});
    expect(tx.cliente.upsert).not.toHaveBeenCalled();
    expect(pos.crearEnTransaccion).toHaveBeenCalledWith(expect.objectContaining({clienteId:45,condicionPago:'CREDITO',observacion:expect.stringContaining('DIST-2-1')}),3,2,tx,0,expect.anything());
    expect(tx.auditoria.create).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({detalle:expect.objectContaining({clienteId:45,responsableCredito:'CLIENTE'})})}));
    expect((await tx.pedidoDistribuidor.findFirst()).distribuidorId).toBe(7);
  });
  it('no admite cliente ajeno o inactivo',async()=>{
    const {service,tx,pos}=escenario('COBRO_POSTERIOR');tx.cliente.findFirst=jest.fn().mockResolvedValue(null);
    await expect(service.entregar(1,datos,actor)).rejects.toThrow('no está activo');expect(pos.crearEnTransaccion).not.toHaveBeenCalled();
  });
  it('exige identificar al cliente y no inventa una deuda del distribuidor',async()=>{
    const {service,tx,pos}=escenario('COBRO_POSTERIOR');
    await expect(service.entregar(1,{...datos,clienteId:undefined},actor)).rejects.toThrow('Selecciona el cliente');
    expect(tx.cliente.upsert).not.toHaveBeenCalled();expect(pos.crearEnTransaccion).not.toHaveBeenCalled();
  });
  it('recupera el cliente seleccionado por el distribuidor',async()=>{
    const {service,tx,pos,control}=escenario('PAGO_ANTES');control.clienteId=45;tx.cliente.findFirst=jest.fn().mockResolvedValue({id:45});
    await service.entregar(1,{...datos,clienteId:undefined},actor);
    expect(pos.crearEnTransaccion.mock.calls[0][0].clienteId).toBe(45);
  });
  it('el reintento del crédito no vuelve a vender y no permite cambiar el deudor',async()=>{
    const {service,tx,pos,control}=escenario('PAGO_ANTES');tx.cliente.findFirst=jest.fn().mockResolvedValue({id:45});
    tx.auditoria.create.mockImplementation(({data})=>Object.assign(control,data.detalle));
    await service.entregar(1,datos,actor);await service.entregar(1,datos,actor);
    expect(pos.crearEnTransaccion).toHaveBeenCalledTimes(1);
    await expect(service.entregar(1,{...datos,clienteId:46},actor)).rejects.toThrow('ya fue entregado');
  });
});
