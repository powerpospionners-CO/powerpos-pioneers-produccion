const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const cargar=(ruta)=>{const m={exports:{}};new Function('exports','require','module',ts.transpileModule(fs.readFileSync(ruta,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText)(m.exports,(id)=>id==='react'?{Fragment:'f'}:id==='react/jsx-runtime'?{jsx:()=>null,jsxs:()=>null}:{},m);return m.exports;};
const {bloques}=cargar('components/asistente/TextoAsistente.tsx');

test('el asistente muestra párrafos, listas y tablas',()=>{
 const b=bloques('**Ayer** vendiste $1.200.000.\n\n- Centro: $800.000\n- Norte: $400.000\n\n| Sede | Ventas |\n|---|---:|\n| Centro | $800.000 |\n| Norte | $400.000 |\n\n1. Revisa la caja\n2. Compra salsa');
 assert.deepEqual(b.map(x=>x.tipo),['p','lista','tabla','lista']);
 assert.deepEqual(b[2].encabezado,['Sede','Ventas']);
 assert.equal(b[2].filas.length,2);
 assert.equal(b[3].ordenada,true);
});

test('nunca inserta HTML: lo que escriba la IA se muestra como texto',()=>{
 const t=fs.readFileSync('components/asistente/TextoAsistente.tsx','utf8')+fs.readFileSync('components/asistente/PreguntaNegocio.tsx','utf8');
 assert.ok(!t.includes('dangerouslySetInnerHTML'));
 assert.equal(bloques('<img src=x onerror=alert(1)>')[0].texto,'<img src=x onerror=alert(1)>');
});

test('el asistente vive en Mi negocio y solo aparece para dueño y gerente con la IA activada',()=>{
 assert.ok(fs.readFileSync('app/dueno/page.tsx','utf8').includes("['asistente', 'Pregúntale a tu negocio']"));
 const h=fs.readFileSync('components/asistente/useAsistente.ts','utf8');
 assert.ok(h.includes("rol === 'ADMIN_EMPRESA' || rol === 'GERENTE'")&&h.includes('/asistente/estado'));
 assert.ok(fs.readFileSync('app/productos/page.tsx','utf8').includes('<BotonDescripcionIA productoId={editando?.id}'));
});

test('preguntar no bloquea la pantalla con el aviso de guardado',()=>{
 assert.ok(fs.readFileSync('lib/api.ts','utf8').includes('|soporte|asistente)'));
});
