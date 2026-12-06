const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const leer=(f)=>fs.readFileSync(path.resolve(f),'utf8');

test('cada enlace legal del pie abre su propio documento en un modal, sin salir de la pantalla',()=>{
  const s=leer('components/TransparenciaSistema.tsx');
  for(const [clave,texto] of [['privacidad','Privacidad'],['terminos','Condiciones'],['reembolsos','Reembolsos'],['derechos','Mis datos'],['cookies','Cookies y almacenamiento']])
    assert.match(s,new RegExp(`clave: '${clave}', texto: '${texto}'`));
  assert.doesNotMatch(s,/<a href="\/legal#(privacidad|terminos|reembolsos|derechos)">/);
  assert.match(s,/<DialogoSistema titulo=\{titulo\(abierto\)\}/);
  assert.match(s,/datos\[abierto\]/);
});

test('la página pública y el modal usan el mismo renderizado de documentos',()=>{
  assert.match(leer('app/legal/page.tsx'),/<DocumentoLegalVista/);
  assert.match(leer('components/TransparenciaSistema.tsx'),/<DocumentoLegalVista/);
});
