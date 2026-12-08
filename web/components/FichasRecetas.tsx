'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, ChefHat, Clock, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import api from '@/lib/api';

type Resumen = { id: number; nombre: string; imagen: string | null; categoria: string; ingredientes: number; pasos: number; tiempoMin: number | null };
type Linea = { id?: number; nombre: string; cantidad: number; unidad: string };
type Ficha = { pasos: string[]; tiempoMin: number | null; porciones: number; emplatado: string; alergenos: string; actualizadoPor: string | null; actualizadoEn: string | null };
type Detalle = { id: number; nombre: string; imagen: string | null; descripcion: string | null; categoria: string; ingredientes: Linea[]; preparaciones: (Linea & { ingredientes: Linea[] })[]; ficha: Ficha; puedeEditar: boolean };

const campo = 'rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-white focus:border-orange-500 focus:outline-none';
const urlImagen = (src: string | null) => src || null;
const cant = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 2 });
const mensaje = (e: any, d: string) => { const m = e?.response?.data?.message; return Array.isArray(m) ? m.join('. ') : m || d; };

// Recetario de cocina: foto, gramos de la receta del inventario y pasos de preparación.
export default function FichasRecetas() {
  const [lista, setLista] = useState<Resumen[] | null>(null);
  const [buscar, setBuscar] = useState('');
  const [abierta, setAbierta] = useState<Detalle | null>(null);
  const [error, setError] = useState('');
  const fallar = useCallback((e: any, d: string) => setError(mensaje(e, d)), []);
  const cargar = useCallback(() => api.get('/recetas').then((r) => setLista(r.data)).catch((e) => fallar(e, 'No se pudieron cargar las recetas')), [fallar]);
  useEffect(() => { void cargar(); }, [cargar]);
  const abrir = async (id: number) => { try { setAbierta((await api.get(`/recetas/${id}`)).data); setError(''); window.scrollTo({ top: 0 }); } catch (e) { fallar(e, 'No se pudo abrir la receta'); } };

  const grupos = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    const m = new Map<string, Resumen[]>();
    for (const p of lista ?? []) if (!q || p.nombre.toLowerCase().includes(q)) m.set(p.categoria, [...(m.get(p.categoria) ?? []), p]);
    return [...m];
  }, [lista, buscar]);

  const aviso = error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>;
  if (abierta) return <div className="space-y-3">
    <button type="button" onClick={() => { setAbierta(null); void cargar(); }} className="flex items-center gap-1 text-sm text-gray-300"><ArrowLeft size={16} /> Todas las recetas</button>
    {aviso}
    <VerFicha receta={abierta} fallar={fallar} alGuardar={(ficha) => setAbierta({ ...abierta, ficha })} />
  </div>;

  return <div className="space-y-4">
    {aviso}
    <label className="relative block max-w-md"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
      <input aria-label="Buscar receta" placeholder="Buscar plato" value={buscar} onChange={(e) => setBuscar(e.target.value)} className={`${campo} w-full pl-9`} /></label>
    {!lista ? <p className="text-sm text-gray-400">Cargando…</p> : lista.length === 0
      ? <p className="rounded-2xl border border-gray-800 p-6 text-center text-sm text-gray-400">Aún no hay recetas. Arma la receta de cada plato en Productos (ingredientes y gramos) y luego escribe aquí los pasos.</p>
      : grupos.map(([categoria, ps]) => <section key={categoria}>
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">{categoria}</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{ps.map((p) => { const img = urlImagen(p.imagen); return <li key={p.id}>
          <button type="button" onClick={() => void abrir(p.id)} className="w-full overflow-hidden rounded-2xl border border-gray-800 bg-gray-900 text-left transition active:scale-[0.98]">
            <div className="flex aspect-[4/3] items-center justify-center bg-gray-800">{img ? <img src={img} alt="" loading="lazy" className="h-full w-full object-cover" /> : <ChefHat size={36} className="text-gray-600" />}</div>
            <div className="p-3"><p className="font-semibold leading-tight">{p.nombre}</p>
              <p className="mt-1 text-xs text-gray-400">{p.ingredientes} ingredientes · {p.pasos ? `${p.pasos} pasos` : <span className="text-amber-300">sin pasos</span>}{p.tiempoMin ? ` · ${p.tiempoMin} min` : ''}</p></div>
          </button>
        </li>; })}</ul>
      </section>)}
  </div>;
}

function VerFicha({ receta, fallar, alGuardar }: { receta: Detalle; fallar: (e: any, d: string) => void; alGuardar: (f: Ficha) => void }) {
  const [veces, setVeces] = useState(1);
  const [hechos, setHechos] = useState<Set<number>>(new Set());
  const [editando, setEditando] = useState(false);
  const f = receta.ficha;
  const img = urlImagen(receta.imagen);
  // Los gramos de la receta son por unidad vendida; «porciones» de la ficha solo multiplica para tandas.
  const x = (n: number) => cant(n * veces);

  if (editando) return <Editor receta={receta} fallar={fallar} alSalir={(nueva) => { if (nueva) alGuardar(nueva); setEditando(false); }} />;

  return <article className="space-y-4">
    <div className="flex flex-col gap-4 sm:flex-row">
      {img && <img src={img} alt={receta.nombre} className="aspect-[4/3] w-full rounded-2xl object-cover sm:w-72" />}
      <div className="flex-1 space-y-2">
        <p className="text-xs uppercase tracking-wide text-gray-500">{receta.categoria}</p>
        <h2 className="text-3xl font-bold leading-tight">{receta.nombre}</h2>
        <div className="flex flex-wrap gap-2 text-sm">
          {f.tiempoMin && <span className="flex items-center gap-1 rounded-full bg-gray-800 px-3 py-1"><Clock size={14} /> {f.tiempoMin} min</span>}
          {f.alergenos && <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-amber-200"><AlertTriangle size={14} /> {f.alergenos}</span>}
        </div>
        <div className="flex items-center gap-2 text-sm"><span className="text-gray-400">Preparar para</span>
          {[1, 2, 5, 10].map((n) => <button key={n} type="button" aria-pressed={veces === n} onClick={() => setVeces(n)} className={`h-10 min-w-10 rounded-xl px-3 font-bold ${veces === n ? 'bg-orange-500' : 'bg-gray-800 text-gray-300'}`}>{n}</button>)}</div>
        {receta.puedeEditar && <button type="button" onClick={() => setEditando(true)} className="flex items-center gap-2 rounded-xl border border-gray-600 px-3 py-2 text-sm"><Pencil size={14} /> Editar pasos</button>}
      </div>
    </div>

    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h3 className="mb-2 font-semibold">Ingredientes</h3>
        {receta.ingredientes.length === 0 && receta.preparaciones.length === 0 ? <p className="text-sm text-gray-400">Este plato no tiene receta en inventario.</p> :
          <ul className="space-y-1 text-lg">
            {receta.ingredientes.map((i) => <li key={i.id} className="flex justify-between gap-3 border-b border-gray-800/70 py-1"><span>{i.nombre}</span><b className="tabular-nums">{x(i.cantidad)} {i.unidad}</b></li>)}
            {receta.preparaciones.map((p) => <li key={`p${p.id}`} className="border-b border-gray-800/70 py-1">
              <div className="flex justify-between gap-3"><span>{p.nombre}</span><b className="tabular-nums">{x(p.cantidad)} {p.unidad}</b></div>
              <p className="text-xs text-gray-500">Preparación: {p.ingredientes.map((i) => `${i.nombre} ${cant(i.cantidad)} ${i.unidad}`).join(' · ')}</p>
            </li>)}
          </ul>}
      </section>
      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-4">
        <h3 className="mb-2 font-semibold">Preparación</h3>
        {f.pasos.length === 0 ? <p className="text-sm text-gray-400">{receta.puedeEditar ? 'Aún no hay pasos. Pulsa «Editar pasos» para escribirlos.' : 'Aún no hay pasos escritos para este plato.'}</p> :
          <ol className="space-y-2">{f.pasos.map((p, i) => <li key={i}>
            <button type="button" onClick={() => setHechos((h) => { const n = new Set(h); if (n.has(i)) n.delete(i); else n.add(i); return n; })} className={`flex w-full gap-3 rounded-xl p-2 text-left text-lg ${hechos.has(i) ? 'text-gray-500 line-through' : ''}`}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${hechos.has(i) ? 'bg-emerald-600 text-white' : 'bg-orange-500/20 text-orange-200'}`}>{i + 1}</span><span>{p}</span>
            </button>
          </li>)}</ol>}
        {f.emplatado && <div className="mt-4 rounded-xl bg-gray-800/60 p-3"><p className="text-xs font-semibold uppercase text-gray-400">Emplatado</p><p className="whitespace-pre-line">{f.emplatado}</p></div>}
      </section>
    </div>
    {f.actualizadoEn && <p className="text-xs text-gray-500">Actualizada por {f.actualizadoPor} el {new Date(f.actualizadoEn).toLocaleDateString('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' })}. Los gramos vienen de la receta en Productos.</p>}
  </article>;
}

function Editor({ receta, fallar, alSalir }: { receta: Detalle; fallar: (e: any, d: string) => void; alSalir: (f?: Ficha) => void }) {
  const [pasos, setPasos] = useState<string[]>(receta.ficha.pasos.length ? receta.ficha.pasos : ['']);
  const [tiempo, setTiempo] = useState(receta.ficha.tiempoMin ? String(receta.ficha.tiempoMin) : '');
  const [emplatado, setEmplatado] = useState(receta.ficha.emplatado);
  const [alergenos, setAlergenos] = useState(receta.ficha.alergenos);
  const [ocupado, setOcupado] = useState(false);
  const mover = (i: number, d: number) => setPasos((p) => { const n = [...p]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const guardar = async (e: React.FormEvent) => {
    e.preventDefault(); setOcupado(true);
    try { const r = await api.put(`/recetas/${receta.id}`, { pasos, tiempoMin: tiempo === '' ? null : Number(tiempo), emplatado, alergenos }); alSalir(r.data); }
    catch (err) { fallar(err, 'No se pudo guardar la receta'); }
    finally { setOcupado(false); }
  };
  return <form onSubmit={guardar} className="space-y-4">
    <h2 className="text-2xl font-bold">{receta.nombre}</h2>
    <div className="flex flex-wrap gap-3">
      <label className="text-sm text-gray-300">Tiempo (min)<input inputMode="numeric" value={tiempo} onChange={(e) => setTiempo(e.target.value.replace(/[^0-9]/g, ''))} className={`${campo} mt-1 block w-28`} /></label>
      <label className="flex-1 text-sm text-gray-300">Alérgenos<input placeholder="Ej. lácteos, gluten, maní" maxLength={300} value={alergenos} onChange={(e) => setAlergenos(e.target.value)} className={`${campo} mt-1 block w-full`} /></label>
    </div>
    <fieldset className="space-y-2"><legend className="mb-1 text-sm text-gray-300">Pasos</legend>
      {pasos.map((p, i) => <div key={i} className="flex items-start gap-2">
        <span className="mt-2 w-6 text-right text-sm font-bold text-gray-500">{i + 1}.</span>
        <textarea aria-label={`Paso ${i + 1}`} rows={2} maxLength={400} value={p} onChange={(e) => setPasos(pasos.map((x, j) => (j === i ? e.target.value : x)))} className={`${campo} flex-1`} />
        <div className="flex flex-col gap-1">
          <button type="button" aria-label="Subir paso" disabled={i === 0} onClick={() => mover(i, -1)} className="rounded-lg bg-gray-800 p-1 disabled:opacity-30"><ArrowUp size={14} /></button>
          <button type="button" aria-label="Bajar paso" disabled={i === pasos.length - 1} onClick={() => mover(i, 1)} className="rounded-lg bg-gray-800 p-1 disabled:opacity-30"><ArrowDown size={14} /></button>
        </div>
        <button type="button" aria-label="Quitar paso" onClick={() => setPasos(pasos.length > 1 ? pasos.filter((_, j) => j !== i) : [''])} className="mt-1 rounded-lg p-2 text-gray-400 hover:text-red-300"><Trash2 size={16} /></button>
      </div>)}
      {pasos.length < 40 && <button type="button" onClick={() => setPasos([...pasos, ''])} className="ml-8 flex items-center gap-1 text-sm text-orange-300"><Plus size={14} /> Agregar paso</button>}
    </fieldset>
    <label className="block text-sm text-gray-300">Emplatado y presentación<textarea rows={3} maxLength={1000} value={emplatado} onChange={(e) => setEmplatado(e.target.value)} className={`${campo} mt-1 block w-full`} /></label>
    <p className="text-xs text-gray-500">Los ingredientes y gramos se editan en Productos › receta, para que el inventario descuente lo mismo que dice la ficha.</p>
    <div className="flex gap-2">
      <button type="submit" disabled={ocupado} className="rounded-xl bg-orange-500 px-5 py-2 font-bold disabled:opacity-40">{ocupado ? 'Guardando…' : 'Guardar'}</button>
      <button type="button" onClick={() => alSalir()} className="rounded-xl border border-gray-600 px-5 py-2">Cancelar</button>
    </div>
  </form>;
}
