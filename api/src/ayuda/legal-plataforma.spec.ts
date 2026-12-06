import { LegalPlataformaService, validarLegal } from './legal-plataforma';
import { ContactoSoporteService, validarContacto } from './contacto-soporte';
import { TiendaPublicaController } from '../tienda/tienda.controller';
describe('Identidad y privacidad públicas', () => {
 const borrador = { responsable:'', identificacion:'', direccion:'', correo:'', telefono:'', privacidad:'', terminos:'', reembolsos:'', cookies:'', revisado:false, publicado:false };
 it('permite borradores sin inventar una persona jurídica y bloquea publicar incompletos',()=>{
  expect(validarLegal(borrador).publicado).toBe(false);
  expect(()=>validarLegal({...borrador,publicado:true,revisado:true})).toThrow('Complete');
  expect(()=>validarLegal({...borrador,correo:'mal'})).toThrow('Correo');
 });
 it('no revela borradores y solo el superadmin escribe en la base de control',async()=>{
  const control:any={ajusteRegistro:{findUnique:jest.fn().mockResolvedValue({datos:{...borrador,responsable:'Privado'}}),upsert:jest.fn()},$executeRawUnsafe:jest.fn()};
  const p:any={control},contacto=new ContactoSoporteService(p),s=new LegalPlataformaService(p,contacto);
  expect(await s.obtener()).toEqual({publicado:false});
  expect((await s.obtener(true)).responsable).toBe('Privado');
  await expect(s.guardar({id:2,rol:'ADMIN_EMPRESA'},borrador)).rejects.toThrow('superadministrador');
  expect(control.ajusteRegistro.upsert).not.toHaveBeenCalled();
  await s.guardar({id:1,rol:'SUPERADMIN'},borrador);
  expect(control.ajusteRegistro.upsert.mock.calls[0][0].create.clave).toBe('legal-plataforma');
 });
 it('valida horarios estructurados y genera el texto desde las horas reales',()=>{
  const horarios=Array.from({length:7},(_,dia)=>({dia,abierto:dia===0,apertura:'08:00',cierre:'18:00'}));
  expect(validarContacto({horarios}).horario).toBe('Lunes: 08:00–18:00');
  expect(()=>validarContacto({horarios:[...horarios.slice(0,6)]})).toThrow('siete');
  expect(()=>validarContacto({horarios:horarios.map(h=>({...h,apertura:'25:00'}))})).toThrow('inválido');
  expect(()=>validarContacto({horarios:horarios.map(h=>({...h,cierre:'08:00'}))})).toThrow('diferentes');
 });
 it('no registra pedidos públicos sin una aceptación expresa',()=>{
  const service:any={solicitar:jest.fn()};const c=new TiendaPublicaController(service,{} as any,{} as any);
  expect(()=>c.pedir('demo',{})).toThrow('autorizar');expect(service.solicitar).not.toHaveBeenCalled();
  c.pedir('demo',{consentimientoPedido:true});expect(service.solicitar).toHaveBeenCalled();
 });
});
