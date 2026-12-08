const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const cargar=(ruta)=>{const m={exports:{}};new Function('exports','require','module',ts.transpileModule(fs.readFileSync(ruta,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(m.exports,()=>({}),m);return m.exports;};
const {foto}=cargar('lib/fotos.ts');

test('Google puede entrar a las secciones y productos de la tienda',()=>{
 const r=fs.readFileSync('app/robots.ts','utf8');
 assert.ok(!r.includes('"/tienda/",'),'el subdominio publica sus páginas bajo /tienda/');
 assert.ok(r.includes('"/dashboard"')&&r.includes('"/api/"'),'el panel sigue fuera de Google');
 const s=fs.readFileSync('app/sitemap.ts','utf8');
 assert.ok(!s.includes('urlPublicaTienda'),'el mapa general no consulta cada subdominio');
});

test('las fotos subidas se piden reducidas y lo demás queda igual',()=>{
 assert.equal(foto('https://api.powerpospioneers.com/uploads/catalogo/catalogo-1-2.png',400),'https://api.powerpospioneers.com/img/400/catalogo/catalogo-1-2.png');
 assert.equal(foto('https://api.powerpospioneers.com/uploads/productos/producto-9.JPG',160),'https://api.powerpospioneers.com/img/160/productos/producto-9.JPG');
 for(const u of ['/tienda/portada-ingredientes.png','https://otra.com/foto.png','https://api.powerpospioneers.com/uploads/catalogo/../x.png','https://api.powerpospioneers.com/uploads/privado/x.png','javascript:alert(1)'])
  assert.equal(foto(u,400),u);
 assert.equal(foto('',400),'');
 assert.equal(foto(null,400),'');
});

test('tarjetas, ficha, carrito y vista previa de WhatsApp usan el tamaño justo',()=>{
 const t=fs.readFileSync('app/tienda/[slug]/TiendaFigma.tsx','utf8');
 assert.ok(t.includes('foto(product.image, className.includes("detail-photo") ? 1600 : 800)'));
 assert.ok(t.includes('foto(item.image, 160)'));
 assert.ok(fs.readFileSync('app/tienda/[slug]/[seccion]/[productoId]/page.tsx','utf8').includes('foto(producto!.imagen, 800)'));
});
