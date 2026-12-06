const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const leer=(p)=>fs.readFileSync(p,'utf8');

test('los destacados se muestran como platos estrella numerados',()=>{
 const inicio=leer('components/InicioComercial.tsx');
 assert.ok(inicio.includes('<PlatosEstrella'));
 assert.ok(inicio.includes('destacadosIds'));
 const platos=leer('components/tienda/PlatosEstrella.tsx');
 assert.ok(platos.includes('IntersectionObserver'));
 assert.ok(platos.includes('padStart(2, "0")'));
 assert.ok(platos.includes('Agotado'));
});

test('la carta interactiva es opcional y se puede cambiar a tarjetas',()=>{
 const tienda=leer('app/tienda/[slug]/TiendaFigma.tsx');
 assert.ok(tienda.includes('t.catalogoCarta ? "carta" : "tarjetas"'));
 assert.ok(tienda.includes('<CartaInteractiva'));
 const carta=leer('components/tienda/CartaInteractiva.tsx');
 assert.ok(carta.includes('e.pointerType !== "mouse"'),'la foto flotante solo sigue al mouse');
 assert.ok(carta.includes('aria-expanded'),'en celular se abre con un toque accesible');
});

test('la pantalla de carga sale una vez por sesión y solo si la empresa la activa',()=>{
 const tienda=leer('app/tienda/[slug]/TiendaFigma.tsx');
 assert.ok(tienda.includes('t.pantallaCarga && <PantallaCarga'));
 const carga=leer('components/tienda/PantallaCarga.tsx');
 assert.ok(carga.includes('sessionStorage.getItem(llave)'));
 assert.ok(carga.includes('onClick={() => setFase("saliendo")}'),'tocarla la cierra');
});

test('el seguimiento muestra la moto avanzando por los pasos del pedido',()=>{
 const pedido=leer('app/tienda/[slug]/PedidoTienda.tsx');
 assert.ok(pedido.includes('<RutaPedido'));
 const ruta=leer('components/tienda/RutaPedido.tsx');
 assert.ok(ruta.includes('"EN_CAMINO"'));
 assert.ok(ruta.includes('aria-hidden="true"'),'la animación es decorativa; los pasos siguen en texto');
});

test('mi tienda permite activar la presentación',()=>{
 const ajustes=leer('app/mi-tienda/ExperienciaTienda.tsx');
 assert.ok(ajustes.includes('catalogoCarta'));
 assert.ok(ajustes.includes('pantallaCarga'));
});
