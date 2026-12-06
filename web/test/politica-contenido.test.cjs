const {test}=require('node:test');
const assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
const cargar=(ruta)=>{const m={exports:{}};new Function('exports','require','module',ts.transpileModule(fs.readFileSync(ruta,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText)(m.exports,()=>({}),m);return m.exports;};
const {politicaTienda,politicaPanel,nuevoNonce}=cargar('lib/politicaContenido.ts');
const directiva=(p,n)=>p.split('; ').find(d=>d.startsWith(n+' '));

test('la tienda solo ejecuta scripts firmados en esa respuesta',()=>{
 const n=nuevoNonce();
 assert.notEqual(n,nuevoNonce());
 assert.match(n,/^[A-Za-z0-9+/]{22}==$/);
 const p=politicaTienda(n);
 assert.equal(directiva(p,'script-src').split(' ').slice(0,3).join(' '),`script-src 'nonce-${n}' 'strict-dynamic'`);
 assert.ok(!directiva(p,'script-src').includes('unsafe-eval'));
 assert.equal(directiva(p,'script-src-attr'),"script-src-attr 'none'");
 assert.equal(directiva(p,'object-src'),"object-src 'none'");
 assert.equal(directiva(p,'frame-ancestors'),"frame-ancestors 'none'");
});

test('el panel no carga scripts de afuera, ni atributos onclick/onerror, y solo habla con su API',()=>{
 const p=politicaPanel();
 assert.equal(directiva(p,'script-src'),"script-src 'self' 'unsafe-inline'");
 assert.equal(directiva(p,'script-src-attr'),"script-src-attr 'none'");
 assert.ok(!directiva(p,'connect-src').includes(' https: '));
 assert.equal(directiva(p,'base-uri'),"base-uri 'self'");
});

test('el proxy aplica la política a toda página y firma la tienda',()=>{
 const s=fs.readFileSync('proxy.ts','utf8');
 assert.ok(!/NextResponse\.(next|rewrite)\(\)/.test(s.replace(/NextResponse\.(next|rewrite)\(\{|NextResponse\.rewrite\(destino, \{/g,'')));
 assert.ok(s.includes("cabeceras.set('x-nonce', nonce)"));
 assert.equal((fs.readFileSync('components/AnaliticaTienda.tsx','utf8').match(/nonce=\{nonce\}/g)||[]).length,3);
});
