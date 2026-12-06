const {test}=require('node:test'),assert=require('node:assert/strict'),ts=require('typescript'),fs=require('node:fs'),Module=require('node:module'),path=require('node:path');
const file=path.resolve('lib/legalPowerpos.ts'),m=new Module(file,module);
m._compile(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,file);
const {documentosLegales,borradoresLegales,aplicarDatosLegales,bloquesLegales}=m.exports;
const datos={responsable:'Operador de Prueba',identificacion:'CC 123',direccion:'Calle 1 # 2-3, Pereira',correo:'datos@operador.test',telefono:'300 000 0000',actualizadoEn:'2026-12-06T15:00:00.000Z'};

test('incluye los cinco documentos con texto base dentro del límite de la API',()=>{
  assert.deepEqual(documentosLegales.map(([k])=>k),['privacidad','terminos','reembolsos','cookies','encargo']);
  for(const [k] of documentosLegales){const t=borradoresLegales[k];assert.ok(t.length>1500,k);assert.ok(t.length<=16000,`${k}: ${t.length}`);assert.doesNotMatch(t,/[<>]/,k);}
});

test('reemplaza todos los marcadores con la identidad publicada',()=>{
  for(const [k] of documentosLegales){
    const r=aplicarDatosLegales(borradoresLegales[k],datos);
    assert.doesNotMatch(r,/\{[a-z]+\}/,k);
    assert.match(r,/Operador de Prueba|datos@operador\.test/,k);
  }
  assert.match(aplicarDatosLegales('Desde el {fecha}',datos),/6 de diciembre de 2026/);
  assert.equal(aplicarDatosLegales('{correo} y {telefono}',{correo:'a@b.co'}),'a@b.co y [telefono]');
});

test('la política de datos contiene los elementos mínimos y plazos de la Ley 1581',()=>{
  const t=borradoresLegales.privacidad;
  for(const frase of ['{responsable}','{direccion}','{correo}','{telefono}','10 días hábiles','15 días hábiles','8 días hábiles','reclamo en trámite','Finalidades','rige desde el {fecha}'])assert.ok(t.includes(frase),frase);
  assert.ok(borradoresLegales.reembolsos.includes('15 días calendario'));
  assert.ok(borradoresLegales.encargo.includes('2.2.2.25.5.2'));
});

test('convierte el formato simple en títulos, párrafos y viñetas sin interpretar HTML',()=>{
  const b=bloquesLegales('Intro\nsigue\n\n## 1. Título\n- uno\n- dos\nTexto <b>x</b>\n### Sub');
  assert.deepEqual(b,[{tipo:'p',texto:'Intro sigue'},{tipo:'h2',texto:'1. Título'},{tipo:'ul',items:['uno','dos']},{tipo:'p',texto:'Texto <b>x</b>'},{tipo:'h3',texto:'Sub'}]);
  const bloques=bloquesLegales(borradoresLegales.privacidad);
  assert.ok(bloques.filter(x=>x.tipo==='h2').length>=14);
});
