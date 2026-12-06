const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function cargar(ruta,deps={}){
 const m={exports:{}};
 const js=ts.transpileModule(fs.readFileSync(ruta,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 new Function('exports','require','module',js)(m.exports,(n)=>deps[n],m);
 return m.exports;
}
const comercio=cargar('lib/comercioTienda.ts');
const {tituloSeo,descripcionSeo,tiendaSchema,preguntasSchema,LIMITE_TITULO,LIMITE_DESCRIPCION}=cargar('lib/seoContenido.ts',{'./comercioTienda':comercio});
const prod=(id,cat,disponible=true)=>({id,nombre:'P'+id,descripcion:'',precio:'1000',imagen:'',disponible,stockActual:1,categoria:{nombre:cat}});
const base={nombre:'Chila Market',logo:'https://x.test/logo.png',telefono:'3001234567',direccion:'Calle 5 # 3-20',config:{descripcion:'',ciudadesEntrega:['La Dorada'],zonas:[],pedidosHabilitados:true,instagram:'chilamarket',facebook:'',tiktok:'',preguntasFrecuentes:[],horarios:[{dia:0,abierto:true,apertura:'09:00',cierre:'18:00'},{dia:6,abierto:false,apertura:'',cierre:''}]},productos:[prod(1,'Salsas'),prod(2,'Salsas'),prod(3,'Dulces'),prod(4,'Chiles'),prod(5,'Bebidas',false)]};

test('el título automático dice qué vende y dónde, sin pasar del límite',()=>{
 assert.equal(tituloSeo(base),'Salsas, Dulces y Chiles en La Dorada | Chila Market');
 const largo={...base,nombre:'Distribuidora de Productos Importados del Eje Cafetero'};
 const t=tituloSeo(largo);assert.ok(t.length<=LIMITE_TITULO,t);assert.ok(!t.endsWith('…'),t);
 assert.equal(tituloSeo({...base,productos:[],config:{...base.config,ciudadesEntrega:[]}}),'Chila Market · Tienda en línea');
 assert.equal(tituloSeo({...base,productos:[]}),'Chila Market · Tienda en línea en La Dorada');
});
test('el título y la descripción propios mandan',()=>{
 const propia={...base,config:{...base.config,seoTitulo:'Productos mexicanos en La Dorada',seoDescripcion:'Salsas y dulces importados.'}};
 assert.equal(tituloSeo(propia),'Productos mexicanos en La Dorada');
 assert.equal(descripcionSeo(propia),'Salsas y dulces importados.');
});
test('la descripción automática no promete pedidos si la tienda no los recibe',()=>{
 assert.match(descripcionSeo(base),/Domicilios en La Dorada\. Consulta precios y haz tu pedido en línea\./);
 const sin=descripcionSeo({...base,config:{...base.config,pedidosHabilitados:false}});
 assert.ok(!/pedido|Domicilios/.test(sin),sin);
 assert.ok(descripcionSeo({...base,config:{...base.config,descripcion:'x '.repeat(200)}}).length<=LIMITE_DESCRIPCION);
});
test('los datos de la tienda incluyen ciudad, horario y redes publicados',()=>{
 const s=tiendaSchema(base,'https://chila.powerpospioneers.com/');
 assert.deepEqual(s.areaServed,[{'@type':'City',name:'La Dorada'}]);
 assert.equal(s.openingHoursSpecification.length,1);
 assert.equal(s.openingHoursSpecification[0].dayOfWeek,'https://schema.org/Monday');
 assert.deepEqual(s.sameAs,['https://instagram.com/chilamarket']);
 assert.equal(s.address.addressLocality,undefined);
 assert.equal(tituloSeo({...base,productos:[prod(9,'ABARROTES')]}),'Abarrotes en La Dorada | Chila Market');
});
test('las preguntas frecuentes se marcan como FAQPage y se omiten vacías',()=>{
 assert.equal(preguntasSchema(base),null);
 const f=preguntasSchema({...base,config:{...base.config,preguntasFrecuentes:[{pregunta:'¿Dónde comprar productos mexicanos en La Dorada?',respuesta:'En Chila Market, con domicilio.'},{pregunta:' ',respuesta:'x'}]}});
 assert.equal(f['@type'],'FAQPage');assert.equal(f.mainEntity.length,1);
 assert.equal(f.mainEntity[0].acceptedAnswer.text,'En Chila Market, con domicilio.');
});
test('las páginas usan el título, los datos y las preguntas',()=>{
 const inicio=fs.readFileSync('app/tienda/[slug]/page.tsx','utf8');
 assert.ok(inicio.includes('tituloSeo(tienda)')&&inicio.includes('tiendaSchema(tienda, url)'));
 assert.ok(fs.readFileSync('app/tienda/[slug]/[seccion]/page.tsx','utf8').includes('preguntasSchema'));
 assert.ok(fs.readFileSync('app/mi-tienda/page.tsx','utf8').includes('"seoTitulo"'));
});
