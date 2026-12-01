import { CreditoCorreoService, AVISO_CREDITO } from './credito-correo.service';
describe('Aviso del crédito al cliente',()=>{
 function preparar(email='cliente@example.com', reclamado=1, enviado=true){
  const trabajo={id:1,empresaId:2,entidadId:10,detalle:{clienteId:45,numero:'PED-10',total:30000,saldo:20000,vencimiento:'2026-12-09'}};
  const db:any={auditoria:{findMany:jest.fn().mockResolvedValue([trabajo]),updateMany:jest.fn().mockResolvedValue({count:reclamado})},pedido:{findFirst:jest.fn().mockResolvedValue({estado:'ENTREGADO',cliente:{nombre:'Cliente ficticio',email},detalles:[{cantidad:2,producto:{nombre:'Producto prueba'}}]})},empresa:{findUnique:jest.fn().mockResolvedValue({nombre:'Empresa de prueba'})}};
  const correo:any={enviarAvisoCredito:jest.fn().mockResolvedValue(enviado)};
  return {db,correo,s:new CreditoCorreoService(db,correo)};
 }
 it('envía al correo del cliente, incluye deuda y vencimiento y no modifica finanzas',async()=>{
  const {db,correo,s}=preparar();await s.procesarSede();
  expect(correo.enviarAvisoCredito).toHaveBeenCalledWith('cliente@example.com','Empresa de prueba',expect.stringContaining('2026-12-09'));
  const texto=correo.enviarAvisoCredito.mock.calls[0][2];expect(texto).toContain('Saldo al registrar');expect(texto).toContain('Abono inicial');
  expect(db.auditoria.updateMany).toHaveBeenLastCalledWith({where:{id:1,accion:'ENVIANDO'},data:{accion:'ENVIADO'}});
 });
 it('un segundo trabajador no repite un correo ya reclamado',async()=>{
  const {s,correo}=preparar('cliente@example.com',0);await s.procesarSede();expect(correo.enviarAvisoCredito).not.toHaveBeenCalled();
 });
 it('no sustituye un correo faltante por el del distribuidor o administrador',async()=>{
  const {s,correo,db}=preparar('');await s.procesarSede();expect(correo.enviarAvisoCredito).not.toHaveBeenCalled();expect(db.auditoria.updateMany.mock.calls[1][0].data.accion).toBe('SIN_CORREO');
 });
 it('mantiene un envío incierto en revisión, sin repetir automáticamente',async()=>{
  const {s,db}=preparar('cliente@example.com',1,false);await s.procesarSede();expect(db.auditoria.updateMany.mock.calls[1][0].data.accion).toBe('REVISAR');
 });
 it('encola la notificación usando la transacción que confirma la venta',async()=>{
  const {s,db}=preparar();db.auditoria.create=jest.fn();await s.encolar(db,{id:3,empresaId:2},{id:10,numero:'PED-10',total:30000,cuentaCredito:{saldo:20000}},45,'2026-12-09');
  expect(db.auditoria.create).toHaveBeenCalledWith({data:expect.objectContaining({entidad:AVISO_CREDITO,entidadId:10,accion:'PENDIENTE',detalle:expect.objectContaining({clienteId:45,saldo:20000})})});
 });
});

import { FinancieroService } from '../financiero/financiero.service';
describe('Reintento manual del aviso',()=>{
 it('solo reencola estados fallidos de la misma empresa y venta',async()=>{
  const db:any={auditoria:{updateMany:jest.fn().mockResolvedValue({count:1})}};
  await new FinancieroService(db).reintentarCorreoCredito(2,10);
  expect(db.auditoria.updateMany).toHaveBeenCalledWith({where:{empresaId:2,entidad:'AVISO_CREDITO_CLIENTE',entidadId:10,accion:{in:['SIN_CORREO','REVISAR']}},data:{accion:'PENDIENTE'}});
 });
 it('no reencola un aviso enviado o ajeno',async()=>{
  const db:any={auditoria:{updateMany:jest.fn().mockResolvedValue({count:0})}};
  await expect(new FinancieroService(db).reintentarCorreoCredito(2,10)).rejects.toThrow('no está disponible');
 });
});
