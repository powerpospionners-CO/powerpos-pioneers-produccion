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

test('la animación se ve aunque el equipo tenga las animaciones apagadas, con una sola vuelta',()=>{
  const css=leer('components/seguridad/codigo-verificacion.css');
  const bloque=css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(bloque,/\.otp \.otp-caja \{ transition-duration: [^}]*!important/);
  assert.match(bloque,/animation-iteration-count: 1 !important/);
  assert.doesNotMatch(bloque,/animation: none/);
});

test('el inicio de sesión usa el código animado y mantiene los códigos de recuperación',()=>{
  const s=leer('app/login/page.tsx');
  assert.match(s,/<CodigoVerificacion/);
  assert.match(s,/onCompleto=\{verificarCodigo\}/);
  assert.match(s,/Usar un código de recuperación/);
  assert.match(s,/\/auth\/login\/2fa/);
});
