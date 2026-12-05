const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const m = { exports: {} };
new Function('exports', ts.transpileModule(fs.readFileSync('lib/carteraPresentacion.ts','utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText)(m.exports);
test('distingue vencido, hoy, siguiente semana y fecha desconocida', () => {
  const f = m.exports.estadoVencimiento;
  assert.equal(f('2026-12-04T05:00:00Z','2026-12-05'),'vencido');
  assert.equal(f('2026-12-05T05:00:00Z','2026-12-05'),'hoy');
  assert.equal(f('2026-12-12','2026-12-05'),'proximo');
  assert.equal(f('2026-12-13','2026-12-05'),'vigente');
  assert.equal(f('sin fecha','2026-12-05'),'revisar');
});
