'use client';

import { useEffect, useId, useRef, useState } from 'react';
import api from '@/lib/api';

// El superadministrador quita la 2FA de un administrador que perdió su celular y sus códigos.
export default function RestablecerDosPasosAdmin({ empresaId, email, nombre }: { empresaId: number; email: string; nombre: string }) {
  const [abierto, setAbierto] = useState(false);
  const dialogo = useRef<HTMLDialogElement>(null);
  const tituloId = useId();
  const [modo, setModo] = useState('RESTABLECER');
  const [form, setForm] = useState({ motivo: '', password: '', codigo: '' });
  const [estado, setEstado] = useState<{ ok: boolean; texto: string } | null>(null);
  const [enviando, setEnviando] = useState(false);
  useEffect(() => {
    const d = dialogo.current;
    if (abierto && d && !d.open) d.showModal();
    else if (!abierto && d?.open) d.close();
  }, [abierto]);
  useEffect(() => {
    setAbierto(false); setForm({ motivo: '', password: '', codigo: '' }); setEstado(null);
  }, [empresaId, email]);
  const cerrar = () => {
    if (enviando) return;
    setAbierto(false); setEstado(null); setForm({ motivo: '', password: '', codigo: '' });
  };
  const campo = 'mt-1 min-w-0 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white';
  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnviando(true); setEstado(null);
    try {
      await api.post('/auth/seguridad/superadmin/restablecer-2fa', { empresaId, email, ...form, modo });
      setEstado({ ok: true, texto: modo === 'OPCIONAL' ? `Listo. La 2FA quedó opcional para ${nombre} en esta empresa y sus sesiones se cerraron.` : modo === 'EXIGIR' ? `Listo. ${nombre} deberá activar la 2FA y sus sesiones se cerraron.` : `Listo. ${nombre} entrará solo con su contraseña y el sistema le pedirá activar la verificación de nuevo.` });
      setForm({ motivo: '', password: '', codigo: '' });
    } catch (err: any) {
      setEstado({ ok: false, texto: err?.response?.data?.message || 'No se pudo restablecer' });
    } finally { setEnviando(false); }
  };
  return <>
    <button type="button" onClick={() => setAbierto(true)} className="text-xs border border-slate-700 rounded-lg px-3 py-1.5 text-slate-300 hover:border-sky-500">Administrar 2FA</button>
    <dialog ref={dialogo} aria-labelledby={tituloId} onCancel={e => { e.preventDefault(); cerrar(); }} onClose={cerrar} className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-slate-700 bg-slate-950 p-0 text-left text-white shadow-2xl backdrop:bg-black/70">
    <form onSubmit={enviar} className="min-w-0 space-y-4 p-5 sm:p-6">
      <h2 id={tituloId} className="text-lg font-semibold">Administrar verificación en dos pasos</h2>
      <fieldset disabled={enviando} className="min-w-0 space-y-4">
      <p className="text-xs text-slate-300">Administra la verificación de <strong>{nombre}</strong> solo en esta empresa. Se cerrarán sus sesiones y quedará registro del motivo. Se intentará avisar si tiene correo personal configurado.</p>
      <label className="block text-xs text-slate-400">Acción<select className={campo} value={modo} disabled={enviando} onChange={e => { setModo(e.target.value); setEstado(null); }}>
        <option value="RESTABLECER">Restablecer y exigir activación de nuevo</option>
        <option value="OPCIONAL">Quitar 2FA y dejarla opcional para este administrador</option>
        <option value="EXIGIR">Volver a exigir 2FA a este administrador</option>
      </select></label>
      {modo === 'OPCIONAL' && <p role="alert" className="text-xs text-amber-300">Esta excepción reduce la protección de esta cuenta: podrá entrar solo con su contraseña. No cambia la protección de otros administradores ni del superadmin.</p>}
      <label className="block text-xs text-slate-400">Motivo<textarea required minLength={10} maxLength={200} className={campo} value={form.motivo} onChange={(e) => setForm({ ...form, motivo: e.target.value })} placeholder="Ej.: perdió el celular, confirmado por WhatsApp" /></label>
      <label className="block text-xs text-slate-400">Tu contraseña<input required type="password" autoComplete="current-password" className={campo} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
      <label className="block text-xs text-slate-400">Tu código de verificación<input required inputMode="numeric" autoComplete="one-time-code" maxLength={11} className={campo} value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} /></label>
      {estado && <p role={estado.ok ? "status" : "alert"} className={`text-sm ${estado.ok ? 'text-emerald-400' : 'text-red-400'}`}>{estado.texto}</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={enviando} onClick={cerrar} className="min-w-28 flex-1 rounded-lg border border-slate-700 px-4 py-2.5 text-sm">Cerrar</button>
        <button disabled={enviando || form.motivo.trim().length < 10} className="min-w-28 flex-1 rounded-lg bg-sky-700 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{enviando ? 'Aplicando…' : 'Aplicar cambio'}</button>
      </div>
      </fieldset>
    </form>
    </dialog>
  </>;
}
