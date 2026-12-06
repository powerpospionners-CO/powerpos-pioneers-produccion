const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const leer=(f)=>fs.readFileSync(path.resolve(f),'utf8');

test('el código animado conserva un solo campo real con autollenado, teclado numérico y pegado',()=>{
  const c=leer('components/seguridad/CodigoVerificacion.tsx');
  assert.equal((c.match(/<input/g)||[]).length,1);
  assert.match(c,/autoComplete="one-time-code"/);
  assert.match(c,/inputMode="numeric"/);
  assert.ok(c.includes('.replace(/\\D/g, "").slice(0, LARGO)'));
  assert.match(c,/aria-live="polite"/);
});

test('respeta la preferencia de menos movimiento',()=>{
  assert.match(leer('components/seguridad/codigo-verificacion.css'),/@media \(prefers-reduced-motion: reduce\)/);
  assert.match(leer('components/seguridad/CodigoVerificacion.tsx'),/prefers-reduced-motion: reduce/);
});

test('el inicio de sesión usa el código animado y mantiene los códigos de recuperación',()=>{
  const s=leer('app/login/page.tsx');
  assert.match(s,/<CodigoVerificacion/);
  assert.match(s,/onCompleto=\{verificarCodigo\}/);
  assert.match(s,/Usar un código de recuperación/);
  assert.match(s,/\/auth\/login\/2fa/);
});
