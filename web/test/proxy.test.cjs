const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const ts = require('typescript');
const { NextRequest } = require('next/server');
const archivo = path.join(__dirname, '../proxy.ts');
const modulo = { exports: {} };
const transpilar = (ruta) => ts.transpileModule(fs.readFileSync(ruta, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const globales = { process, Headers, URL, crypto, btoa };
const requerir = (id) => {
  if (!id.startsWith('./lib/')) return createRequire(archivo)(id);
  const m = { exports: {} };
  vm.runInNewContext(transpilar(path.join(__dirname, '..', id + '.ts')), { module: m, exports: m.exports, require: createRequire(archivo), ...globales });
  return m.exports;
};
vm.runInNewContext(transpilar(archivo), { module: modulo, exports: modulo.exports, require: requerir, ...globales });
const { proxy } = modulo.exports;
test('los apartados internos se sirven en el dominio de la empresa', () => {
  for (const ruta of ['/codigos-barras', '/auditoria', '/gastos', '/pos', '/configuracion']) {
    const r = proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com' + ruta, { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } }));
    assert.equal(r.headers.get('x-middleware-rewrite'), null);
    assert.equal(r.headers.get('x-middleware-next'), '1');
    assert.equal(r.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
});
test('la raíz del dominio de empresa conserva su tienda pública', () => {
  const r = proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com/', { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } }));
  assert.equal(r.headers.get('x-middleware-rewrite'), 'https://enchilamarketpereira.powerpospioneers.com/tienda/enchilamarketpereira');
});

test('las páginas públicas separadas no se confunden con Productos del panel', () => {
 for (const seccion of ['productos','nosotros','contacto']) {
  const r = proxy(new NextRequest(`https://enchilamarketpereira.powerpospioneers.com/tienda/${seccion}`, { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } }));
  assert.equal(r.headers.get('x-middleware-rewrite'), `https://enchilamarketpereira.powerpospioneers.com/tienda/enchilamarketpereira/${seccion}`);
  assert.equal(r.headers.get('x-robots-tag'), null);
 }
 const panel = proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com/productos', { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } }));
 assert.equal(panel.headers.get('x-middleware-next'), '1'); assert.equal(panel.headers.get('x-robots-tag'), 'noindex, nofollow');
});

test('reescribe fichas y políticas públicas sin confundir el panel',()=>{for(const [ruta,destino] of [['/tienda/productos/800','/tienda/empresa/productos/800'],['/tienda/politicas','/tienda/empresa/politicas']]){const r=proxy(new NextRequest('https://empresa.powerpospioneers.com'+ruta,{headers:{host:'empresa.powerpospioneers.com'}}));assert.equal(r.headers.get('x-middleware-rewrite'),'https://empresa.powerpospioneers.com'+destino);}});

test('las páginas de categoría del dominio de empresa se reescriben a su tienda', () => {
  const r = proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com/tienda/categorias/12', { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } }));
  assert.equal(r.headers.get('x-middleware-rewrite'), 'https://enchilamarketpereira.powerpospioneers.com/tienda/enchilamarketpereira/categorias/12');
});

test('reservas y cuenta públicas se reescriben a la tienda y el panel de reservas no', () => {
  const host = { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } };
  assert.equal(proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com/tienda/reservas', host)).headers.get('x-middleware-rewrite'), 'https://enchilamarketpereira.powerpospioneers.com/tienda/enchilamarketpereira/reservas');
  const panel = proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com/reservas', host));
  assert.equal(panel.headers.get('x-middleware-rewrite'), null); assert.equal(panel.headers.get('x-robots-tag'), 'noindex, nofollow');
});

test('la tienda sale con firma propia y el panel con la política fija', () => {
  const tienda = proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com/', { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } }));
  const otra = proxy(new NextRequest('https://enchilamarketpereira.powerpospioneers.com/', { headers: { host: 'enchilamarketpereira.powerpospioneers.com' } }));
  const csp = tienda.headers.get('content-security-policy');
  assert.match(csp, /script-src 'nonce-[^']+' 'strict-dynamic'/);
  assert.notEqual(csp, otra.headers.get('content-security-policy'));
  assert.match(tienda.headers.get('x-middleware-request-x-nonce'), /==$/);
  const panel = proxy(new NextRequest('https://app.powerpospioneers.com/pos', { headers: { host: 'app.powerpospioneers.com' } }));
  assert.match(panel.headers.get('content-security-policy'), /script-src 'self' 'unsafe-inline'; script-src-attr 'none'/);
});
