"use client";

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { iniciarCarga, terminarCarga } from '@/lib/cargas';
import { DIAS, reglaEnCurso, type ReglaHoraFeliz } from '@/lib/horaFeliz';

type Categoria = { id: number; nombre: string; parentId?: number | null };
const nueva = (): ReglaHoraFeliz => ({ id: '', nombre: 'Hora feliz', activa: true, dias: [1, 2, 3, 4, 5], desde: '17:00', hasta: '19:00', porcentaje: 20, categorias: [] });
const campo = 'rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none';

// Precios rebajados por franja horaria. Se aplican solos en caja y mesas de esta sede.
export default function HoraFelizConfig() {
  const [reglas, setReglas] = useState<ReglaHoraFeliz[] | null>(null);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [mensaje, setMensaje] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/pedidos/hora-feliz').then(({ data }) => setReglas(Array.isArray(data?.reglas) ? data.reglas : []))
      .catch(() => setError('No se pudo consultar la hora feliz. Recarga la página.'));
    api.get('/categorias').then(({ data }) => setCategorias(Array.isArray(data) ? data : [])).catch(() => undefined);
  }, []);

  const cambiar = (i: number, cambio: Partial<ReglaHoraFeliz>) => { setMensaje(''); setReglas((rs) => rs && rs.map((r, j) => (j === i ? { ...r, ...cambio } : r))); };
  const alternar = (lista: number[], valor: number) => (lista.includes(valor) ? lista.filter((x) => x !== valor) : [...lista, valor]);

  const guardar = async () => {
    if (!reglas || guardando) return;
    setGuardando(true); setMensaje(''); setError('');
    const carga = iniciarCarga(700, 'guardado');
    let fallo = false;
    try {
      const { data } = await api.put('/pedidos/hora-feliz', { reglas });
      setReglas(data.reglas);
      setMensaje('Hora feliz guardada. La caja y las mesas la aplican solas en el horario indicado.');
    } catch (e: unknown) {
      fallo = true;
      const detalle = e as { response?: { data?: { message?: string } } };
      setError(detalle.response?.data?.message || 'No se pudo guardar la hora feliz.');
    } finally { terminarCarga(carga, fallo); setGuardando(false); }
  };

  const ahora = new Date();
  return <section className="mt-4 space-y-4 rounded-xl border border-gray-800 bg-gray-900 p-6">
    <div>
      <h3 className="font-semibold text-white">Hora feliz</h3>
      <p className="text-sm text-gray-400">Rebaja automática por días y horas, para todo el menú o solo algunas categorías. La caja muestra el precio rebajado y el servidor lo cobra igual; si varias reglas coinciden, se usa la de mayor descuento. Aplica únicamente a esta sede y no cambia los precios de la tienda web.</p>
    </div>
    {reglas === null && !error && <p className="text-sm text-gray-400">Consultando…</p>}
    {reglas?.map((r, i) => {
      const enCurso = r.id && reglaEnCurso(r, ahora);
      return <fieldset key={r.id || `nueva-${i}`} className="space-y-3 rounded-lg border border-gray-800 bg-gray-950 p-4">
        <legend className="sr-only">Regla {r.nombre}</legend>
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Nombre de la regla" value={r.nombre} maxLength={40} onChange={(e) => cambiar(i, { nombre: e.target.value })} className={`${campo} flex-1 min-w-40`} />
          {enCurso && <span className="rounded-full bg-fuchsia-500/15 px-2 py-1 text-xs font-semibold text-fuchsia-200">En curso</span>}
          <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={r.activa} onChange={(e) => cambiar(i, { activa: e.target.checked })} /> Activa</label>
          <button type="button" onClick={() => { setMensaje(''); setReglas((rs) => rs && rs.filter((_, j) => j !== i)); }} className="text-sm text-red-300 hover:text-red-200">Quitar</button>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Días">
          {DIAS.map((d, n) => <button key={d} type="button" aria-pressed={r.dias.includes(n)} onClick={() => cambiar(i, { dias: alternar(r.dias, n) })}
            className={`rounded-lg px-3 py-1.5 text-sm ${r.dias.includes(n) ? 'bg-orange-600 text-white' : 'bg-gray-800 text-gray-400'}`}>{d}</button>)}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm text-gray-300">
          <label className="flex items-center gap-2">De <input type="time" value={r.desde} onChange={(e) => cambiar(i, { desde: e.target.value })} className={campo} /></label>
          <label className="flex items-center gap-2">a <input type="time" value={r.hasta} onChange={(e) => cambiar(i, { hasta: e.target.value })} className={campo} /></label>
          <label className="flex items-center gap-2">Descuento <input type="number" min={1} max={90} value={r.porcentaje} onChange={(e) => cambiar(i, { porcentaje: Math.round(Number(e.target.value)) })} className={`${campo} w-20`} /> %</label>
        </div>
        {r.desde > r.hasta && <p className="text-xs text-gray-400">Cruza la medianoche: empieza el día marcado y termina al día siguiente.</p>}
        {categorias.length > 0 && <details className="text-sm text-gray-300">
          <summary className="cursor-pointer">{r.categorias.length ? `Solo ${r.categorias.length} ${r.categorias.length === 1 ? 'categoría' : 'categorías'}` : 'Todo el menú'} · elegir categorías</summary>
          <div className="mt-2 flex flex-wrap gap-1">
            {categorias.map((c) => <button key={c.id} type="button" aria-pressed={r.categorias.includes(c.id)} onClick={() => cambiar(i, { categorias: alternar(r.categorias, c.id) })}
              className={`rounded-full px-3 py-1 text-xs ${r.categorias.includes(c.id) ? 'bg-fuchsia-600 text-white' : 'bg-gray-800 text-gray-400'}`}>{c.nombre}</button>)}
          </div>
          <p className="mt-1 text-xs text-gray-500">Una categoría incluye sus subcategorías. Sin elegir ninguna, aplica a todo el menú.</p>
        </details>}
      </fieldset>;
    })}
    {reglas && <div className="flex flex-wrap gap-2">
      <button type="button" disabled={reglas.length >= 10} onClick={() => { setMensaje(''); setReglas([...reglas, nueva()]); }} className="rounded-lg bg-gray-800 px-4 py-2 text-sm text-white hover:bg-gray-700 disabled:opacity-40">Agregar regla</button>
      <button type="button" disabled={guardando} onClick={() => void guardar()} className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-500 disabled:opacity-50">{guardando ? 'Guardando…' : 'Guardar hora feliz'}</button>
    </div>}
    {mensaje && <p role="status" className="text-sm text-emerald-300">{mensaje}</p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}
