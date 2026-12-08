'use client';

import { useEffect, useRef, useState } from 'react';
import { Clock, Delete, LogIn, LogOut } from 'lucide-react';
import api from '@/lib/api';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';

type Resultado = { tipo: 'ENTRADA' | 'SALIDA'; nombre: string; hora: string; minutos?: number; tarde?: number; turno?: { inicio: string; fin: string }; olvidadas?: number };
const duracion = (m: number) => `${Math.floor(m / 60)} h ${m % 60} min`;

// Marcación de entrada y salida con PIN, pensada para el equipo del local.
export default function MarcarPage() {
  const [pin, setPin] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [ahora, setAhora] = useState<Date | null>(null);
  const limpiar = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setAhora(new Date());
    const t = setInterval(() => setAhora(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const reiniciar = (ms: number) => {
    if (limpiar.current) clearTimeout(limpiar.current);
    limpiar.current = setTimeout(() => { setResultado(null); setError(''); }, ms);
  };

  const enviar = async (valor: string) => {
    if (ocupado || valor.length < 4) return;
    setOcupado(true); setError(''); setResultado(null);
    try {
      const { data } = await api.post('/asistencia/marcar', { pin: valor });
      if (data?.ok === false) throw { response: { data: { message: data.mensaje } } };
      setResultado(data);
      reiniciar(6000);
    } catch (e: any) {
      const m = e?.response?.data?.message;
      setError(Array.isArray(m) ? m.join('. ') : m || 'No se pudo marcar');
      reiniciar(4000);
    } finally { setPin(''); setOcupado(false); }
  };

  const tecla = (d: string) => { if (!ocupado && pin.length < 6) setPin((p) => p + d); };
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) tecla(e.key);
      else if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      else if (e.key === 'Enter') void enviar(pin);
    };
    window.addEventListener('keydown', alTeclear);
    return () => window.removeEventListener('keydown', alTeclear);
  });

  return <AuthGuard>
    <Navbar />
    <main className="mx-auto flex min-h-[80dvh] max-w-md flex-col items-center justify-center gap-5 p-4 text-white">
      <div className="text-center">
        <p className="flex items-center justify-center gap-2 text-sm uppercase tracking-widest text-gray-400"><Clock size={16} /> Marcar entrada o salida</p>
        <p className="mt-1 text-5xl font-bold tabular-nums" suppressHydrationWarning>{ahora ? ahora.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota' }) : '--:--'}</p>
        <p className="text-sm capitalize text-gray-400" suppressHydrationWarning>{ahora ? ahora.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'America/Bogota' }) : ''}</p>
      </div>

      <div aria-live="polite" className="min-h-28 w-full">
        {resultado ? <div className={`rounded-2xl border p-4 text-center ${resultado.tipo === 'ENTRADA' ? 'border-emerald-500/50 bg-emerald-500/10' : 'border-sky-500/50 bg-sky-500/10'}`}>
          <p className="flex items-center justify-center gap-2 text-2xl font-bold">{resultado.tipo === 'ENTRADA' ? <LogIn /> : <LogOut />}{resultado.tipo === 'ENTRADA' ? `¡Hola, ${resultado.nombre}!` : `¡Hasta luego, ${resultado.nombre}!`}</p>
          <p className="mt-1 text-gray-200">{resultado.tipo === 'ENTRADA' ? 'Entrada' : 'Salida'} a las <b>{resultado.hora}</b>{resultado.minutos !== undefined && <> · trabajaste {duracion(resultado.minutos)}</>}</p>
          {resultado.turno && <p className="text-sm text-gray-400">Tu turno: {resultado.turno.inicio} a {resultado.turno.fin}</p>}
          {resultado.tarde && <p className="mt-1 text-sm font-semibold text-amber-300">Llegaste {resultado.tarde} min tarde</p>}
          {!!resultado.olvidadas && <p className="mt-1 text-sm text-amber-200">Tenías una entrada sin salida; el administrador la revisará.</p>}
        </div> : error ? <p role="alert" className="rounded-2xl border border-red-500/50 bg-red-500/10 p-4 text-center font-semibold text-red-200">{error}</p>
          : <p className="pt-6 text-center text-gray-400">Escribe tu PIN y presiona «Marcar»</p>}
      </div>

      <div className="flex h-12 items-center gap-3" aria-label={`PIN con ${pin.length} números`}>
        {Array.from({ length: Math.max(4, pin.length) }, (_, i) => <span key={i} className={`h-4 w-4 rounded-full ${i < pin.length ? 'bg-orange-400' : 'border border-gray-600'}`} />)}
      </div>

      <div className="grid w-full grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} type="button" onClick={() => tecla(d)} className="h-16 touch-manipulation rounded-2xl bg-gray-800 text-2xl font-bold active:scale-95 active:bg-gray-700">{d}</button>)}
        <button type="button" aria-label="Borrar" onClick={() => setPin((p) => p.slice(0, -1))} className="flex h-16 touch-manipulation items-center justify-center rounded-2xl bg-gray-800 active:scale-95"><Delete /></button>
        <button type="button" onClick={() => tecla('0')} className="h-16 touch-manipulation rounded-2xl bg-gray-800 text-2xl font-bold active:scale-95 active:bg-gray-700">0</button>
        <button type="button" disabled={ocupado || pin.length < 4} onClick={() => void enviar(pin)} className="h-16 touch-manipulation rounded-2xl bg-orange-500 text-lg font-bold active:scale-95 disabled:opacity-40">{ocupado ? '…' : 'Marcar'}</button>
      </div>
      <p className="text-center text-xs text-gray-500">El PIN lo asigna el administrador en Horarios. Es personal: no lo compartas.</p>
    </main>
  </AuthGuard>;
}
