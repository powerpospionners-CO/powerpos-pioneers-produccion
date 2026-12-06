const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const leer=(p)=>fs.readFileSync(p,'utf8');

test('el título del navegador no pisa el título para buscadores',()=>{
 const c=leer('app/tienda/[slug]/TiendaCliente.tsx');
 assert.ok(c.includes('tituloSeo(tienda)'));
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

test('la vista cambia al instante con los datos que ya tiene el navegador',()=>{
 const c=leer('app/tienda/[slug]/TiendaCliente.tsx');
 assert.ok(c.includes('setOptimista({ ruta, seccion, productoId: id })'));
 assert.ok(c.includes('useEffect(() => setOptimista(null), [pathname])'),'la ruta real reemplaza a la optimista');
 assert.ok(c.includes('if (url.origin !== window.location.origin) return;'),'enlaces externos no se tocan');
});

test('modo oscuro solo si la empresa lo activa, y fotos con carga y crecimiento',()=>{
 const t=leer('app/tienda/[slug]/TiendaFigma.tsx');
 assert.ok(t.includes('t.modoOscuro ? " oscuro-auto" : ""'));
 const css=leer('components/tienda/modo-oscuro.css');
 assert.ok(css.includes('@media (prefers-color-scheme: dark)'));
 assert.ok(css.includes('--paper: color-mix(in srgb, var(--orange) 3%, #14110e) !important'),'gana a los colores en línea de cada tienda');
 const js=leer('components/tienda/PulidoTienda.tsx');
 assert.ok(js.includes('useFotoQueCrece()')&&js.includes('useFotosConCarga()'));
 assert.ok(leer('app/mi-tienda/ExperienciaTienda.tsx').includes('casilla("modoOscuro"'));
});

test('formularios sin zoom en iPhone y con teclado adecuado',()=>{
 assert.match(leer('components/tienda/pulido-tienda.css'),/select, textarea\) \{ font-size: 16px; \}/);
 const p=leer('app/tienda/[slug]/PedidoTienda.tsx');
 assert.ok(p.includes('autoCapitalize="characters"')&&p.includes('inputMode="numeric"'));
});

test('el navegador no vuelve a descargar el catálogo en cada navegación',()=>{
 const c=leer('app/tienda/[slug]/TiendaCliente.tsx');
 assert.ok(c.includes('}, [slug, intento]);'),'la descarga no depende de la sección');
 assert.ok(c.includes('if (intento > 0) void cargar();'),'no repite lo que el servidor ya entregó');
 assert.ok(c.includes('document.visibilityState === "visible"'),'pestañas ocultas no consultan');
 assert.ok(c.includes('const RENOVAR_MS = 60000;'));
});

test('el recibo del cliente se configura con vista previa del mismo diseño que imprime',()=>{
 const c=leer('components/ReciboClienteConfig.tsx');
 assert.ok(c.includes("api.post('/impresion/ticket/vista-previa', ticket)"),'la vista previa la arma el servidor');
 assert.ok(c.includes("api.patch('/impresion/ticket/configuracion', ticket)"));
 assert.ok(leer('app/configuracion/page.tsx').includes("usuario?.rol === 'ADMIN_EMPRESA' && <ReciboClienteConfig />"));
});
