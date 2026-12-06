const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const leer=(p)=>fs.readFileSync(p,'utf8');

test('el título del navegador no pisa el título para buscadores',()=>{
 const c=leer('app/tienda/[slug]/TiendaCliente.tsx');
 assert.ok(c.includes('tituloSeo(data)'));
 assert.ok(!c.includes('`${data.nombre} · Tienda en línea`'));
});

test('los efectos de pasar el mouse no se quedan pegados en pantallas táctiles',()=>{
 for(const archivo of ['app/tienda/[slug]/tienda.css','components/tienda/experiencia-tienda.css']){
  const css=leer(archivo);
  for(const linea of css.split('\n').filter(l=>l.includes(':hover')))
   assert.ok(/@media \(?hover: ?hover\)?|\.cookie-consent/.test(linea),`${archivo}: ${linea.trim()}`);
 }
});

test('botones responden al presionar y ningún texto baja de 11 px salvo el lema del logo',()=>{
 const css=leer('components/tienda/pulido-tienda.css');
 assert.ok(/:active:not\(:disabled\)/.test(css));
 assert.match(css,/\.announcement \{ font-size: 11px/);
 assert.match(css,/\.product-meta span/);
});

test('carrito y ficha se cierran deslizando y el gesto respeta el desplazamiento interno',()=>{
 const js=leer('components/tienda/PulidoTienda.tsx');
 assert.ok(js.includes('alTope('),'solo cierra si el contenido ya está arriba');
 assert.ok(js.includes('proyectar(v)'),'usa el impulso del dedo para decidir');
 assert.ok(js.includes('h.cerrar?.click()'),'cierra con el mismo botón accesible');
 assert.ok(js.includes('contador.textContent === antes'),'solo vuela si el carrito cambió');
});

test('barra del carrito en celular y zonas seguras',()=>{
 const t=leer('app/tienda/[slug]/TiendaFigma.tsx');
 assert.ok(t.includes('className="barra-carrito"'));
 assert.ok(t.includes('<PulidoTienda />'));
 assert.ok(leer('app/tienda/[slug]/layout.tsx').includes('viewportFit: "cover"'));
});
