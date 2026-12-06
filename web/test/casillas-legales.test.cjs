const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const leer=(f)=>fs.readFileSync(path.resolve(f),'utf8');
const formularios=['app/tienda/[slug]/PedidoTienda.tsx','components/tienda/ReservaTienda.tsx','components/tienda/BoletinTienda.tsx','components/tienda/CuentaTienda.tsx','app/registro/[slug]/page.tsx'];

test('las dos casillas son independientes, obligatorias, sin premarcar y con su documento al lado',()=>{
  const c=leer('components/legal/CasillasLegales.tsx');
  assert.equal((c.match(/type="checkbox"/g)||[]).length,2);
  assert.match(c,/name="aceptaTerminos"[\s\S]*required/);
  assert.match(c,/name="aceptaPrivacidad"[\s\S]*required/);
  assert.match(c,/casillasVacias[^=]*= \{ aceptaTerminos: false, aceptaPrivacidad: false \}/);
  assert.match(c,/enlace\(terminosHref, "términos y condiciones"\)/);
  assert.match(c,/enlace\(privacidadHref, "política de privacidad"\)/);
  assert.doesNotMatch(c,/defaultChecked|checked=\{true\}/);
});

test('cada formulario público usa las dos casillas y envía cada aceptación por separado',()=>{
  for(const f of formularios){
    const s=leer(f);
    assert.match(s,/<CasillasLegales/,f);
    assert.match(s,/terminosHref=/,f);
    assert.match(s,/privacidadHref=/,f);
    assert.match(s,/\.\.\.casillas|: casillas\)/,f);
    assert.doesNotMatch(s,/consentimiento(Pedido)?\s*[:,]/,f);
  }
});

test('el registro por QR no pide la dirección y explica para qué sirve cada dato opcional',()=>{
  const s=leer('app/registro/[slug]/page.tsx');
  assert.doesNotMatch(s,/direccion/);
  assert.match(s,/Solo el nombre es obligatorio/);
});
