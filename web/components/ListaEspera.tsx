'use client';

import { useEffect, useState } from 'react';
import type { Mesa } from '@/lib/mesas';

export type GrupoEspera = { id: string; nombre: string; personas: number; telefono: string; nota: string; llegoEn: string };
export type EstadoEspera = { grupos: GrupoEspera[]; sentadosHoy: number; promedioMinutos: number | null };

const campo = 'rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none';
const minutosDesde = (iso: string, ahora: number) => Math.max(0, Math.floor((ahora - new Date(iso).getTime()) / 60000));

// Grupos que llegan sin mesa libre: se anotan, se ve cuánto llevan esperando y se sientan en una mesa libre.
export default function ListaEspera({ espera, mesas, ocupado, onAnotar, onSentar, onRetirar }: {
  espera: EstadoEspera;
  mesas: Mesa[];
  ocupado: boolean;
  onAnotar: (datos: { nombre: string; personas: number; telefono: string; nota: string }) => Promise<boolean>;
  onSentar: (id: string, mesa: number) => void;
  onRetirar: (grupo: GrupoEspera) => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const [form, setForm] = useState({ nombre: '', personas: '2', telefono: '', nota: '' });
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const libres = mesas.filter((m) => !m.cuenta);
  const anotar = async () => {
    if (!form.nombre.trim()) return;
    if (await onAnotar({ nombre: form.nombre.trim(), personas: Number(form.personas) || 1, telefono: form.telefono.trim(), nota: form.nota.trim() })) {
      setForm({ nombre: '', personas: '2', telefono: '', nota: '' });
    }
  };

  return <section aria-label="Lista de espera" className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 className="font-semibold text-sky-100">Lista de espera {espera.grupos.length > 0 && <span className="ml-1 rounded-full bg-sky-600 px-2 py-0.5 text-xs text-white">{espera.grupos.length}</span>}</h2>
        <p className="text-xs text-gray-400">
          {espera.promedioMinutos !== null ? `Hoy se esperó en promedio ${espera.promedioMinutos} min · ${espera.sentadosHoy} grupos sentados` : 'Anota a quien llega sin mesa libre y siéntalo cuando se desocupe una.'}
        </p>
      </div>
      <button type="button" onClick={() => setAbierta((a) => !a)} aria-expanded={abierta} className="rounded-lg bg-sky-600 px-3 py-2 text-sm font-bold text-white">{abierta ? 'Cerrar' : 'Anotar grupo'}</button>
    </div>

    {abierta && <form className="mt-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void anotar(); }}>
      <input aria-label="Nombre" placeholder="Nombre" required maxLength={60} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={`${campo} min-w-36 flex-1`} />
      <input aria-label="Personas" type="number" min={1} max={50} value={form.personas} onChange={(e) => setForm({ ...form, personas: e.target.value })} className={`${campo} w-20`} />
      <input aria-label="Celular (opcional)" placeholder="Celular (opcional)" inputMode="tel" maxLength={20} value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className={`${campo} w-40`} />
      <input aria-label="Nota (opcional)" placeholder="Nota: terraza, silla de bebé…" maxLength={120} value={form.nota} onChange={(e) => setForm({ ...form, nota: e.target.value })} className={`${campo} min-w-40 flex-1`} />
      <button type="submit" disabled={ocupado || !form.nombre.trim()} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Anotar</button>
    </form>}

    {espera.grupos.length > 0 && <ul className="mt-3 divide-y divide-gray-800">
      {espera.grupos.map((g, i) => {
        const min = minutosDesde(g.llegoEn, ahora);
        const sugeridas = libres.filter((m) => m.capacidad >= g.personas);
        return <li key={g.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
          <span className="w-6 text-center font-bold text-sky-300">{i + 1}</span>
          <span className="min-w-0 flex-1">
            <span className="font-semibold">{g.nombre}</span> · {g.personas} p.
            <span className={`ml-2 text-xs ${min >= 30 ? 'font-bold text-red-300' : min >= 15 ? 'text-amber-200' : 'text-gray-400'}`}>esperando {min} min</span>
            {(g.telefono || g.nota) && <span className="block text-xs text-gray-400">{[g.telefono && <a key="t" href={`tel:${g.telefono.replace(/[^\d+]/g, '')}`} className="underline">{g.telefono}</a>, g.nota].filter(Boolean).map((x, j) => <span key={j}>{j > 0 && ' · '}{x}</span>)}</span>}
          </span>
          <select aria-label={`Mesa para ${g.nombre}`} disabled={ocupado || !libres.length} defaultValue="" onChange={(e) => { if (e.target.value) onSentar(g.id, Number(e.target.value)); e.target.value = ''; }} className={campo}>
            <option value="">{libres.length ? 'Sentar en…' : 'Sin mesas libres'}</option>
            {sugeridas.length > 0 && <optgroup label="Le caben">{sugeridas.map((m) => <option key={m.numero} value={m.numero}>{m.nombre} · {m.capacidad} p.</option>)}</optgroup>}
            {libres.length > sugeridas.length && <optgroup label="Más pequeñas">{libres.filter((m) => m.capacidad < g.personas).map((m) => <option key={m.numero} value={m.numero}>{m.nombre} · {m.capacidad} p.</option>)}</optgroup>}
          </select>
          <button type="button" disabled={ocupado} onClick={() => onRetirar(g)} className="rounded-lg border border-gray-600 px-3 py-2 text-xs text-gray-300 disabled:opacity-40">Se fue</button>
        </li>;
      })}
    </ul>}
  </section>;
}
