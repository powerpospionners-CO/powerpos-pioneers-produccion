import { AceptacionPlataformaService, LegalPlataformaService, validarLegal, versionLegal } from './legal-plataforma';
import { ContactoSoporteService, validarContacto } from './contacto-soporte';
import { TiendaPublicaController } from '../tienda/tienda.controller';
describe('Identidad y privacidad públicas', () => {
 const borrador = { responsable:'', identificacion:'', direccion:'', correo:'', telefono:'', privacidad:'', terminos:'', reembolsos:'', cookies:'', encargo:'', revisado:false, publicado:false };
 it('permite borradores sin inventar una persona jurídica y bloquea publicar incompletos',()=>{
  expect(validarLegal(borrador).publicado).toBe(false);
  expect(()=>validarLegal({...borrador,publicado:true,revisado:true})).toThrow('Complete');
  expect(()=>validarLegal({...borrador,correo:'mal'})).toThrow('Correo');
 });
 it('exige el acuerdo de tratamiento para publicar y acepta textos completos',()=>{
  const completo={...borrador,responsable:'Operador',identificacion:'CC 1',direccion:'Calle 1',correo:'datos@operador.test',telefono:'300',privacidad:'p',terminos:'t',reembolsos:'r',cookies:'c',revisado:true,publicado:true};
  expect(()=>validarLegal({...completo,encargo:''})).toThrow('cinco documentos');
  expect(()=>validarLegal({...completo,encargo:undefined})).toThrow('encargo');
  expect(validarLegal({...completo,encargo:'e'.repeat(16000)}).publicado).toBe(true);
  expect(()=>validarLegal({...completo,encargo:'e'.repeat(16001)})).toThrow('encargo');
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
 it('cada usuario del panel acepta por separado la versión publicada y queda la evidencia con IP y navegador',async()=>{
  const filas:any[]=[];
  const publicado={responsable:'Operador',identificacion:'CC 1',direccion:'Calle 1',correo:'a@b.co',telefono:'300',privacidad:'P',terminos:'T',reembolsos:'R',cookies:'C',encargo:'E',publicado:true,revisado:true};
  const control:any={ajusteRegistro:{
    findUnique:jest.fn(async({where}:any)=>{const k=where.empresaId_sucursalId_clave;if(k.clave==='legal-plataforma')return{datos:publicado};return filas.find(f=>f.empresaId===k.empresaId&&f.clave===k.clave)||null;}),
    create:jest.fn(async({data}:any)=>{filas.push(data);return data;}),upsert:jest.fn()},$executeRawUnsafe:jest.fn()};
  const p:any={control},contacto=new ContactoSoporteService(p),legal=new LegalPlataformaService(p,contacto),s=new AceptacionPlataformaService(p,legal,contacto);
  const cajero={id:7,rol:'CAJERO',empresaId:3,sucursalId:1};
  expect(await s.estado({id:1,rol:'SUPERADMIN'})).toEqual({requerida:false});
  expect(await s.estado({id:0,rol:'ADMIN_EMPRESA',empresaId:3})).toEqual({requerida:false});
  const e:any=await s.estado(cajero);
  expect(e).toMatchObject({requerida:true,version:versionLegal(publicado)});
  await expect(s.aceptar(cajero,{aceptaTerminos:true,version:e.version},{})).rejects.toThrow('privacidad');
  await expect(s.aceptar(cajero,{aceptaTerminos:true,aceptaPrivacidad:true,version:'otra'},{})).rejects.toThrow('cambiaron');
  await s.aceptar(cajero,{aceptaTerminos:true,aceptaPrivacidad:true,version:e.version},{ip:'10.0.0.1',userAgent:'Prueba'});
  const ev=filas.find(f=>f.clave.startsWith('acepta-legal:7:'));
  expect(ev.empresaId).toBe(3);
  expect(ev.datos).toMatchObject({usuarioId:7,rol:'CAJERO',ip:'10.0.0.1',userAgent:'Prueba',terminos:{aceptado:true},privacidad:{aceptado:true}});
  expect(filas.find(f=>f.clave.startsWith('legal-version:')).datos.documento.terminos).toBe('T');
  expect((await s.estado(cajero)).requerida).toBe(false);
  publicado.terminos='T2';
  expect((await s.estado(cajero)).requerida).toBe(true);
 });
 it('valida horarios estructurados y genera el texto desde las horas reales',()=>{
  const horarios=Array.from({length:7},(_,dia)=>({dia,abierto:dia===0,apertura:'08:00',cierre:'18:00'}));
  expect(validarContacto({horarios}).horario).toBe('Lunes: 08:00–18:00');
  expect(()=>validarContacto({horarios:[...horarios.slice(0,6)]})).toThrow('siete');
  expect(()=>validarContacto({horarios:horarios.map(h=>({...h,apertura:'25:00'}))})).toThrow('inválido');
  expect(()=>validarContacto({horarios:horarios.map(h=>({...h,cierre:'08:00'}))})).toThrow('diferentes');
 });
 it('no registra pedidos públicos sin aceptar por separado términos y privacidad',()=>{
  const service:any={solicitar:jest.fn()};const c=new TiendaPublicaController(service,{} as any,{} as any,{} as any);
  expect(()=>c.pedir('demo',{})).toThrow('términos');
  expect(()=>c.pedir('demo',{aceptaTerminos:true})).toThrow('privacidad');
  expect(()=>c.pedir('demo',{aceptaPrivacidad:true})).toThrow('términos');
  expect(()=>c.pedir('demo',{consentimientoPedido:true})).toThrow('Actualiza');
  expect(service.solicitar).not.toHaveBeenCalled();
  c.pedir('demo',{aceptaTerminos:true,aceptaPrivacidad:true},undefined,{ip:'1.2.3.4',headers:{'user-agent':'Prueba'}});
  expect(service.solicitar.mock.calls[0][3]).toEqual({ip:'1.2.3.4',userAgent:'Prueba'});
 });
});
