'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, TrendingUp } from 'lucide-react';
import api from '@/lib/api';

type DiaProd = { fecha: string; ventas: number; horas: number; costo: number; porcentaje: number | null; ventasPorHora: number | null };
type HoraProd = { hora: number; ventasPromedio: number; personasPromedio: number; ventasPorPersona: number | null };
type Productividad = { desde: string; hasta: string; dias: DiaProd[]; porHora: HoraProd[]; totales: { ventas: number; costo: number; horas: number; porcentaje: number | null }; referencia: number | null; meta: number | null; sinValorHora: string[] };
type Celda = { dia: number; hora: number; ventasEsperadas: number; personas: number; programadas: number };
type Sugerencia = { semana: string; meta: number | null; referencia: number | null; celdas: Celda[]; semanasHistoria: number };

const campo = 'rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none';
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
const hoyCo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const lunesDe = (f: string) => sumarDias(f, -((new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7));
const diaCorto = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
const indiceDia = (d: number) => (d + 6) % 7; // 0 = domingo en la API; acá la semana empieza el lunes
// Semáforo del costo de personal frente a las ventas: bajo 25 % va bien, hasta 35 % cuidado.
const tono = (p: number | null) => (p === null ? 'text-gray-500' : p <= 25 ? 'text-emerald-300' : p <= 35 ? 'text-amber-300' : 'text-red-300');

export function PersonalVsVentas({ fallar, avisar }: { fallar: (e: any, d: string) => void; avisar: (t: string) => void }) {
  const [rango, setRango] = useState(() => { const h = hoyCo(); return { desde: sumarDias(h, -13), hasta: h }; });
  const [datos, setDatos] = useState<Productividad | null>(null);
  const [lunes, setLunes] = useState(() => sumarDias(lunesDe(hoyCo()), 7));
  const [sug, setSug] = useState<Sugerencia | null>(null);
  const [meta, setMeta] = useState('');

  const cargar = useCallback(() => api.get('/asistencia/productividad', { params: rango }).then((r) => { setDatos(r.data); setMeta(r.data.meta ? String(r.data.meta) : ''); }).catch((e) => fallar(e, 'No se pudo calcular el costo de personal')), [rango, fallar]);
  const cargarSug = useCallback(() => api.get('/asistencia/sugerencia', { params: { semana: lunes } }).then((r) => setSug(r.data)).catch((e) => fallar(e, 'No se pudo calcular la sugerencia')), [lunes, fallar]);
  useEffect(() => { void cargar(); }, [cargar]);
  useEffect(() => { void cargarSug(); }, [cargarSug]);

  const guardarMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post('/asistencia/costos', { ventasPorPersona: meta === '' ? null : Number(meta) }); avisar(meta ? 'Meta guardada. La sugerencia de turnos ya la usa.' : 'Se usará la productividad histórica del local.'); await Promise.all([cargar(), cargarSug()]); } catch (err) { fallar(err, 'No se pudo guardar la meta'); }
  };

  const horasGrilla = useMemo(() => { const hs = [...new Set((sug?.celdas ?? []).map((c) => c.hora))].sort((a, b) => a - b); return hs; }, [sug]);
  const celda = (d: number, h: number) => sug?.celdas.find((c) => indiceDia(c.dia) === d && c.hora === h);

  return <section className="space-y-4">
    <div className="flex flex-wrap items-end gap-2 rounded-xl border border-gray-800 bg-gray-900 p-3">
      <label className="text-xs text-gray-400">Desde<input type="date" value={rango.desde} max={rango.hasta} onChange={(e) => e.target.value && setRango({ ...rango, desde: e.target.value })} className={`${campo} mt-1 block`} /></label>
      <label className="text-xs text-gray-400">Hasta<input type="date" value={rango.hasta} min={rango.desde} onChange={(e) => e.target.value && setRango({ ...rango, hasta: e.target.value })} className={`${campo} mt-1 block`} /></label>
      <p className="ml-auto max-w-md text-xs text-gray-500">El costo sale de las horas marcadas por el valor hora de cada persona (salario mensual ÷ {182} h, o el valor que pongas en «Personas y PIN»). No incluye prestaciones.</p>
    </div>

    {!datos ? <p className="text-sm text-gray-400">Calculando…</p> : <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Dato titulo="Ventas" valor={pesos(datos.totales.ventas)} />
        <Dato titulo="Costo de personal" valor={pesos(datos.totales.costo)} />
        <Dato titulo="Costo / ventas" valor={datos.totales.porcentaje === null ? '—' : `${datos.totales.porcentaje}%`} clase={tono(datos.totales.porcentaje)} />
        <Dato titulo="Ventas por persona-hora" valor={datos.referencia ? pesos(datos.referencia) : '—'} />
      </div>
      {datos.sinValorHora.length > 0 && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">Sin valor hora (su costo cuenta como $0): {datos.sinValorHora.join(', ')}. Ponlo en «Personas y PIN».</p>}
      {datos.dias.length === 0 ? <p className="rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400">No hay ventas ni horas marcadas en estas fechas.</p> :
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="overflow-x-auto rounded-xl border border-gray-800"><table className="w-full text-sm">
            <caption className="p-3 text-left font-semibold">Por día</caption>
            <thead className="bg-gray-900 text-left text-xs uppercase text-gray-400"><tr><th className="p-2">Día</th><th className="text-right">Ventas</th><th className="text-right">Horas</th><th className="text-right">Costo</th><th className="p-2 text-right">%</th></tr></thead>
            <tbody className="divide-y divide-gray-800 tabular-nums">{datos.dias.map((d) => <tr key={d.fecha}>
              <td className="p-2 capitalize">{diaCorto(d.fecha)}</td><td className="text-right">{pesos(d.ventas)}</td><td className="text-right">{d.horas}</td><td className="text-right">{pesos(d.costo)}</td>
              <td className={`p-2 text-right font-semibold ${tono(d.porcentaje)}`}>{d.porcentaje === null ? '—' : `${d.porcentaje}%`}</td>
            </tr>)}</tbody>
          </table></div>
          <div className="overflow-x-auto rounded-xl border border-gray-800"><table className="w-full text-sm">
            <caption className="p-3 text-left font-semibold">Por hora (promedio de los días)</caption>
            <thead className="bg-gray-900 text-left text-xs uppercase text-gray-400"><tr><th className="p-2">Hora</th><th className="text-right">Ventas</th><th className="text-right">Personas</th><th className="p-2 text-right">Ventas por persona</th></tr></thead>
            <tbody className="divide-y divide-gray-800 tabular-nums">{datos.porHora.map((h) => <tr key={h.hora}>
              <td className="p-2">{String(h.hora).padStart(2, '0')}:00</td><td className="text-right">{pesos(h.ventasPromedio)}</td><td className="text-right">{h.personasPromedio}</td>
              <td className={`p-2 text-right ${h.ventasPorPersona !== null && datos.referencia && h.ventasPorPersona < datos.referencia * 0.6 ? 'text-amber-300' : ''}`}>{h.ventasPorPersona === null ? '—' : pesos(h.ventasPorPersona)}</td>
            </tr>)}</tbody>
          </table></div>
        </div>}
    </>}

    <div className="space-y-3 rounded-xl border border-gray-800 bg-gray-900 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="flex items-center gap-2 font-semibold"><TrendingUp size={18} className="text-orange-300" /> Turnos sugeridos</h2>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Semana anterior" onClick={() => setLunes(sumarDias(lunes, -7))} className="rounded-lg bg-gray-800 p-2"><ChevronLeft size={16} /></button>
          <span className="min-w-40 text-center text-sm">Semana del {diaCorto(lunes)}</span>
          <button type="button" aria-label="Semana siguiente" onClick={() => setLunes(sumarDias(lunes, 7))} className="rounded-lg bg-gray-800 p-2"><ChevronRight size={16} /></button>
        </div>
      </div>
      <form onSubmit={guardarMeta} className="flex flex-wrap items-center gap-2 text-sm">
        <label htmlFor="meta-persona" className="text-gray-300">Cada persona debería atender ventas por hora de</label>
        <input id="meta-persona" inputMode="numeric" placeholder={sug?.referencia ? `Histórico: ${sug.referencia}` : 'Ej. 120000'} value={meta} onChange={(e) => setMeta(e.target.value.replace(/\D/g, ''))} className={`${campo} w-40`} />
        <button type="submit" className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-bold">Guardar</button>
        <span className="text-xs text-gray-500">Vacío = usar lo que ha logrado el local.</span>
      </form>
      {!sug ? <p className="text-sm text-gray-400">Calculando…</p> : !sug.meta ? <p className="text-sm text-gray-400">Aún no hay suficientes ventas con horas marcadas para sugerir. Escribe una meta de ventas por persona-hora o espera unas semanas de marcaciones.</p> :
        sug.celdas.length === 0 ? <p className="text-sm text-gray-400">No hay ventas en las últimas semanas para basar la sugerencia.</p> : <>
          <p className="text-xs text-gray-400">Personas sugeridas según las ventas promedio de las últimas {sug.semanasHistoria} semanas, con {pesos(sug.meta)} por persona-hora. Entre paréntesis, las programadas esa semana; en rojo faltan, en azul sobran.</p>
          <div className="overflow-x-auto"><table className="w-full text-center text-xs tabular-nums">
            <thead className="text-gray-400"><tr><th className="p-1 text-left">Hora</th>{DIAS.map((d) => <th key={d} className="p-1">{d}</th>)}</tr></thead>
            <tbody>{horasGrilla.map((h) => <tr key={h} className="border-t border-gray-800">
              <td className="p-1 text-left text-gray-400">{String(h).padStart(2, '0')}:00</td>
              {DIAS.map((_, d) => { const c = celda(d, h); if (!c) return <td key={d} className="p-1 text-gray-700">·</td>;
                const prog = Math.round(c.programadas); const falta = prog < c.personas; const sobra = prog > c.personas;
                return <td key={d} title={`Ventas esperadas ${pesos(c.ventasEsperadas)}`} className={`p-1 ${falta ? 'bg-red-500/15 text-red-200' : sobra ? 'bg-sky-500/15 text-sky-200' : 'text-emerald-200'}`}><b>{c.personas}</b> <span className="text-gray-400">({prog})</span></td>; })}
            </tr>)}</tbody>
          </table></div>
        </>}
    </div>
  </section>;
}

function Dato({ titulo, valor, clase = '' }: { titulo: string; valor: string; clase?: string }) {
  return <div className="rounded-xl border border-gray-800 bg-gray-900 p-3"><p className="text-xs text-gray-400">{titulo}</p><p className={`text-xl font-bold tabular-nums ${clase}`}>{valor}</p></div>;
}
