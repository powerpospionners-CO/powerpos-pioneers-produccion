'use client';

import { use, useEffect, useState } from 'react';
import { Clock, Delete, LogIn, LogOut } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
type Resultado = { tipo: 'ENTRADA' | 'SALIDA'; nombre: string; hora: string; minutos?: number; tarde?: number; turno?: { inicio: string; fin: string }; olvidadas?: number };
const duracion = (m: number) => `${Math.floor(m / 60)} h ${m % 60} min`;

// Página pública que abre el QR del local: el empleado marca desde su celular con su PIN, sin iniciar sesión.
export default function MarcarConQr({ params }: { params: Promise<{ empresa: string; sede: string }> }) {
  const { empresa, sede } = use(params);
  const [codigo, setCodigo] = useState('');
  const [valido, setValido] = useState<boolean | null>(null);
  const [pin, setPin] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const ruta = `${API}/marcacion/${encodeURIComponent(empresa)}/${encodeURIComponent(sede)}`;

  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get('c') || '';
    setCodigo(c);
    fetch(`${ruta}?c=${encodeURIComponent(c)}`).then((r) => (r.ok ? r.json() : { activo: false })).then((d) => setValido(!!d.activo)).catch(() => setValido(false));
  }, [ruta]);

  const enviar = async () => {
    if (ocupado || pin.length < 4) return;
    setOcupado(true); setError('');
    try {
      const r = await fetch(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo, pin }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(Array.isArray(d?.message) ? d.message.join('. ') : d?.message || 'No se pudo marcar');
      if (d?.ok === false) throw new Error(d.mensaje || 'No se pudo marcar');
      setResultado(d);
    } catch (e: any) { setError(e.message); }
    finally { setPin(''); setOcupado(false); }
  };
  const tecla = (d: string) => { if (!ocupado && pin.length < 6) setPin((p) => p + d); };

  return <main className="mx-auto flex min-h-dvh max-w-sm flex-col items-center justify-center gap-5 bg-gray-950 p-5 text-white">
    <p className="flex items-center gap-2 text-sm uppercase tracking-widest text-gray-400"><Clock size={16} /> Marcar entrada o salida</p>
    {valido === null ? <p className="text-gray-400">Verificando el código…</p>
      : !valido ? <div className="rounded-2xl border border-red-500/50 bg-red-500/10 p-5 text-center">
        <p className="font-bold text-red-200">Este código no es válido</p>
        <p className="mt-2 text-sm text-gray-300">Vuelve a escanear el QR que está en el local. Si sigue fallando, avísale al administrador.</p>
      </div>
      : resultado ? <div className={`w-full rounded-2xl border p-5 text-center ${resultado.tipo === 'ENTRADA' ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-sky-500/50 bg-sky-500/10'}`}>
        <p className="flex items-center justify-center gap-2 text-2xl font-bold">{resultado.tipo === 'ENTRADA' ? <LogIn /> : <LogOut />}{resultado.tipo === 'ENTRADA' ? `¡Hola, ${resultado.nombre}!` : `¡Hasta luego, ${resultado.nombre}!`}</p>
        <p className="mt-2 text-gray-200">{resultado.tipo === 'ENTRADA' ? 'Entrada' : 'Salida'} registrada a las <b>{resultado.hora}</b></p>
        {resultado.minutos !== undefined && <p className="text-gray-300">Trabajaste {duracion(resultado.minutos)}</p>}
        {resultado.turno && <p className="text-sm text-gray-400">Tu turno: {resultado.turno.inicio} a {resultado.turno.fin}</p>}
        {resultado.tarde && <p className="mt-1 text-sm font-semibold text-amber-300">Llegaste {resultado.tarde} min tarde</p>}
        {!!resultado.olvidadas && <p className="mt-1 text-sm text-amber-200">Tenías una entrada sin salida; el administrador la revisará.</p>}
        <p className="mt-4 text-xs text-gray-500">Ya puedes cerrar esta página.</p>
      </div>
      : <>
        {error && <p role="alert" className="w-full rounded-xl border border-red-500/50 bg-red-500/10 p-3 text-center text-sm font-semibold text-red-200">{error}</p>}
        <p className="text-center text-gray-300">Escribe tu PIN</p>
        <div className="flex h-10 items-center gap-3" aria-label={`PIN con ${pin.length} números`}>
          {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? 'bg-orange-400' : 'border border-gray-600'}`} />)}
        </div>
        <div className="grid w-full grid-cols-3 gap-3">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} type="button" onClick={() => tecla(d)} className="h-16 touch-manipulation rounded-2xl bg-gray-800 text-2xl font-bold active:scale-95 active:bg-gray-700">{d}</button>)}
          <button type="button" aria-label="Borrar" onClick={() => setPin((p) => p.slice(0, -1))} className="flex h-16 touch-manipulation items-center justify-center rounded-2xl bg-gray-800 active:scale-95"><Delete /></button>
          <button type="button" onClick={() => tecla('0')} className="h-16 touch-manipulation rounded-2xl bg-gray-800 text-2xl font-bold active:scale-95 active:bg-gray-700">0</button>
          <button type="button" disabled={ocupado || pin.length < 4} onClick={() => void enviar()} className="h-16 touch-manipulation rounded-2xl bg-orange-500 text-lg font-bold active:scale-95 disabled:opacity-40">{ocupado ? '…' : 'Marcar'}</button>
        </div>
        <p className="text-center text-xs text-gray-500">Tu PIN es personal: no lo compartas.</p>
      </>}
  </main>;
}
