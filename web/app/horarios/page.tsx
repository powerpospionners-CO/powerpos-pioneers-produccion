'use client';

import { useCallback, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import { CodigoQr, Hoy, Personas, Reporte, Semana } from '@/components/HorariosPaneles';
import { PersonalVsVentas } from '@/components/HorariosCostos';

const mensaje = (e: any, d: string) => { const m = e?.response?.data?.message; return Array.isArray(m) ? m.join('. ') : m || d; };

export default function HorariosPage() {
  const [pestana, setPestana] = useState<'hoy' | 'semana' | 'reporte' | 'costos' | 'personas' | 'qr'>('hoy');
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const avisar = useCallback((t: string) => { setAviso(t); setError(''); setTimeout(() => setAviso(''), 4000); }, []);
  const fallar = useCallback((e: any, d: string) => { setError(mensaje(e, d)); setAviso(''); }, []);

  return <AuthGuard>
    <Navbar />
    <main className="mx-auto max-w-7xl space-y-4 p-4 text-white">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><CalendarClock className="text-orange-300" /> Horarios y asistencia</h1>
        <p className="text-sm text-gray-400">Programa los turnos, mira quién está trabajando y lleva las horas de cada persona. Cada quien marca con su PIN en «Marcar entrada» o desde su celular con el QR del local.</p>
      </header>
      <nav role="tablist" className="flex flex-wrap gap-2">
        {([['hoy', 'Hoy'], ['semana', 'Turnos de la semana'], ['reporte', 'Horas trabajadas'], ['costos', 'Personal vs ventas'], ['personas', 'Personas y PIN'], ['qr', 'QR para el celular']] as const).map(([k, t]) =>
          <button key={k} role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${pestana === k ? 'bg-orange-500 text-white' : 'bg-gray-800 text-gray-300'}`}>{t}</button>)}
      </nav>
      {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
      {aviso && <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">{aviso}</p>}
      {pestana === 'hoy' && <Hoy fallar={fallar} />}
      {pestana === 'semana' && <Semana fallar={fallar} avisar={avisar} />}
      {pestana === 'reporte' && <Reporte fallar={fallar} avisar={avisar} />}
      {pestana === 'costos' && <PersonalVsVentas fallar={fallar} avisar={avisar} />}
      {pestana === 'personas' && <Personas fallar={fallar} avisar={avisar} />}
      {pestana === 'qr' && <CodigoQr fallar={fallar} avisar={avisar} />}
    </main>
  </AuthGuard>;
}
