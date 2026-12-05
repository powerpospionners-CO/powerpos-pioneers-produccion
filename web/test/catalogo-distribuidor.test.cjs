const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const m = { exports: {} };
new Function('exports', ts.transpileModule(fs.readFileSync('lib/catalogoDistribuidor.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(m.exports);
const { buscarProductosDistribuidor, unidadVentaDistribuidor, tieneExistenciasDistribuidor } = m.exports;
const { maximoCantidadDistribuidor } = m.exports;

test('limita cantidades por existencia compartida entre unidades y presentaciones', () => {
  const p = { id: 1, disponible: true, stockActual: 8, presentaciones: [{ id: 10, factorUnidades: 6 }] };
  const unidad = { key: '1:base', productoId: 1, presentacionId: null, cantidad: 2 };
  const paquete = { key: '1:10', productoId: 1, presentacionId: 10, cantidad: 1 };
  assert.equal(maximoCantidadDistribuidor(p, unidad, [unidad]), 8);
  assert.equal(maximoCantidadDistribuidor(p, unidad, [unidad, paquete]), 2);
  assert.equal(maximoCantidadDistribuidor(p, paquete, [unidad, paquete]), 1);
  assert.equal(maximoCantidadDistribuidor({ ...p, stockActual: 1 }, unidad, [unidad, paquete]), 0);
  assert.equal(maximoCantidadDistribuidor({ ...p, disponible: false }, unidad, []), 0);
  assert.equal(maximoCantidadDistribuidor(undefined, unidad, []), 0);
});

test('limita pesos en gramos y rechaza presentaciones sin factor válido', () => {
  const p = { id: 1, disponible: true, stockActual: 1250, presentaciones: [{ id: 10, factorUnidades: 500 }] };
  const granel = { key: '1:base', productoId: 1, presentacionId: null, cantidad: 250 };
  const bolsa = { key: '1:10', productoId: 1, presentacionId: 10, cantidad: 2 };
  assert.equal(maximoCantidadDistribuidor(p, granel, [granel, bolsa]), 250);
  assert.equal(maximoCantidadDistribuidor(p, bolsa, [granel, bolsa]), 2);
  assert.equal(maximoCantidadDistribuidor(p, { ...bolsa, presentacionId: 99 }, []), 0);
});
test('el distribuidor encuentra el chile a granel por nombre y código, sin incluir productos no disponibles', () => {
  const chile = { nombre: 'Chile picoso', codigoBarras: '12345', disponible: true, stockActual: 500, ventaGranel: true, unidadGranel: 'kg' };
  const productos = [chile, { ...chile, nombre: 'Chile retirado', disponible: false }];
  assert.deepEqual(buscarProductosDistribuidor(productos, ' CHILE '), [chile]);
  assert.deepEqual(buscarProductosDistribuidor(productos, '12345'), [chile]);
  assert.deepEqual(buscarProductosDistribuidor(productos, ''), []);
});
test('oculta existencias cero, negativas o desconocidas y solo permite presentaciones completas', () => {
  const p = { nombre: 'Chile', disponible: true, stockActual: 200 };
  assert.deepEqual(buscarProductosDistribuidor([p, ...[0, -1, undefined, NaN].map(stockActual => ({ ...p, stockActual }))], 'chile'), [p]);
  assert.equal(tieneExistenciasDistribuidor(p, 250), false);
  assert.equal(tieneExistenciasDistribuidor(p, 200), true);
  assert.equal(tieneExistenciasDistribuidor(p, 1), true);
});
test('el peso y volumen usan la misma unidad base que el POS, sin convertir paquetes en gramos', () => {
  assert.equal(unidadVentaDistribuidor({ ventaGranel: true, unidadGranel: 'kg' }), 'g');
  assert.equal(unidadVentaDistribuidor({ ventaGranel: true, unidadGranel: 'g' }), 'g');
  assert.equal(unidadVentaDistribuidor({ ventaGranel: true, unidadGranel: null }), 'g');
  assert.equal(unidadVentaDistribuidor({ ventaGranel: true, unidadGranel: 'l' }), 'ml');
  assert.equal(unidadVentaDistribuidor({ ventaGranel: true, unidadGranel: 'ml' }), 'ml');
  assert.equal(unidadVentaDistribuidor({ ventaGranel: true, unidadGranel: 'kg' }, 7), null);
  assert.equal(unidadVentaDistribuidor({ ventaGranel: false }), null);
});
