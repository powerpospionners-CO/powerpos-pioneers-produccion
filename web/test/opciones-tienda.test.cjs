const {test}=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const cargar=f=>{const file=path.resolve(f),m=new Module(file,module);m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText,file);return m.exports;};
const {claveLinea,precioLinea,etiquetaOpciones,normalizarOpciones,tieneOpciones}=cargar('lib/opcionesTienda.ts');
const producto={id:10,precio:'15000',presentaciones:[{id:3,nombre:'Doble',precio:22000}],adicionales:[{id:1,nombre:'Queso',precio:2000},{id:2,nombre:'Tocineta',precio:3000}]};
test('el precio de la línea suma presentación y adicionales con el catálogo vigente',()=>{
 assert.equal(precioLinea(producto,{adicionales:[]}),15000);
 assert.equal(precioLinea(producto,{presentacionId:3,adicionales:[{adicionalId:1,cantidad:2}]}),26000);
 assert.equal(precioLinea(producto,{presentacionId:9,adicionales:[]}),null);
 assert.equal(precioLinea(producto,{adicionales:[{adicionalId:7,cantidad:1}]}),null);
 assert.equal(etiquetaOpciones(producto,{presentacionId:3,adicionales:[{adicionalId:1,cantidad:2}],observacion:'sin cebolla'}),'Doble · + Queso ×2 · Nota: sin cebolla');
 assert(tieneOpciones(producto)); assert(!tieneOpciones({id:1,precio:'1'}));
});
test('las mismas opciones en otro orden son la misma línea; opciones distintas, otra línea',()=>{
 const a=claveLinea(10,{adicionales:[{adicionalId:2,cantidad:1},{adicionalId:1,cantidad:1}]});
 const b=claveLinea(10,{adicionales:[{adicionalId:1,cantidad:1},{adicionalId:2,cantidad:1}],observacion:'  '});
 assert.equal(a,b); assert.notEqual(a,claveLinea(10,{adicionales:[]}));
 assert.deepEqual(normalizarOpciones({adicionales:[{adicionalId:1,cantidad:0}],observacion:' x '}),{adicionales:[],observacion:'x'});
});

test('una referencia se selecciona dentro del producto y distingue sabores en el carrito',()=>{
 const p={id:7,precio:'1000',referencias:[{id:11,sabor:'Mango'},{id:12,sabor:'Sandía'}]};
 assert(tieneOpciones(p));
 assert.equal(precioLinea(p,{adicionales:[]}),null);
 assert.equal(precioLinea(p,{codigoVarianteId:99,adicionales:[]}),null);
 assert.equal(precioLinea(p,{codigoVarianteId:11,adicionales:[]}),1000);
 assert.equal(precioLinea(p,{codigoVarianteId:11,presentacionId:3,adicionales:[]}),null);
 assert.equal(etiquetaOpciones(p,{codigoVarianteId:12,adicionales:[]}),'Sandía');
 assert.notEqual(claveLinea(7,{codigoVarianteId:11,adicionales:[]}),claveLinea(7,{codigoVarianteId:12,adicionales:[]}));
 assert.equal(precioLinea(producto,{codigoVarianteId:11,adicionales:[]}),null);
});

test('un sabor agotado no se puede comprar aunque otro tenga existencias',()=>{
 const p={id:7,precio:'1000',referencias:[{id:11,sabor:'Pollo',stockActual:0},{id:12,sabor:'Carne',stockActual:8}]};
 assert.equal(precioLinea(p,{codigoVarianteId:11,adicionales:[]}),null);
 assert.equal(precioLinea(p,{codigoVarianteId:12,adicionales:[]}),1000);
});
