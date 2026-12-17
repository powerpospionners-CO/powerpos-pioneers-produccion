const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const m = { exports: {} };
new Function('exports', ts.transpileModule(fs.readFileSync('lib/anulacionCredito.ts','utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(m.exports);
const base = { total: '85000', metodoPago: 'CREDITO', devueltoTotal: false, cuentaCredito: { saldo: '50000' }, detalles: [{ id: 1, cantidad: 2 }, { id: 2, cantidad: 1 }], operacionesCaja: [] };
test('arma la devolución total con reposición y calcula lo abonado', () => {
  const a = m.exports.anulacionCredito(base);
  assert.deepEqual(a, { saldo: 50000, abonado: 35000, productos: 3, items: [{ detalleId: 1, cantidad: 2 }, { detalleId: 2, cantidad: 1 }] });
  assert.deepEqual(m.exports.solicitudAnulacion(a, ' error de cajero ', 'EFECTIVO'), { metodoPago: 'EFECTIVO', motivo: 'Anulación de venta a crédito: error de cajero', reponer: true, items: a.items });
});
test('sin abonos el reembolso no aplica', () => {
  assert.equal(m.exports.anulacionCredito({ ...base, cuentaCredito: { saldo: '85000' } }).abonado, 0);
});
test('no aplica a ventas de contado, ya devueltas o con devoluciones parciales', () => {
  assert.equal(m.exports.anulacionCredito({ ...base, metodoPago: 'EFECTIVO' }), null);
  assert.equal(m.exports.anulacionCredito({ ...base, devueltoTotal: true }), null);
  assert.equal(m.exports.anulacionCredito({ ...base, operacionesCaja: [{ detalle: { lineas: [{ detalleId: 1, cantidad: 1 }] } }] }), null);
  assert.equal(m.exports.anulacionCredito({ ...base, cuentaCredito: undefined }), null);
});
