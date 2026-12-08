'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, ClipboardList, Plus, RotateCcw, Search, Send, Trash2 } from 'lucide-react';
import api from '@/lib/api';
import { useDialogo } from '@/components/DialogoConfirmar';

type Dif = { cantidad: number; valor: number } | null;
type Item = { k: string; tipo: 'INGREDIENTE' | 'PRODUCTO'; id: number; nombre: string; unidad: string; grupo: string; codigo: string | null; contado: number | null; por: string | null; en: string | null; esperado?: number; alContar?: number | null; costo?: number; diferencia?: Dif };
type Resumen = { total: number; contados: number; conDiferencia?: number; faltante?: number; sobrante?: number; neto?: number };
type Conteo = { id: string; nombre: string; estado: 'ABIERTO' | 'REVISION' | 'APLICADO' | 'DESCARTADO'; creadoEn: string; nota: string; resumen: Resumen; items?: Item[] };

const campo = 'rounded-xl border border-gray-700 bg-gray-800 px-3 py-2 text-white focus:border-orange-500 focus:outline-none';
const pesos = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('es-CO')}`;
const num = (n: number) => n.toLocaleString('es-CO', { maximumFractionDigits: 3 });
const mensaje = (e: any, d: string) => { const m = e?.response?.data?.message; return Array.isArray(m) ? m.join('. ') : m || d; };
const ESTADO: Record<Conteo['estado'], [string, string]> = { ABIERTO: ['Contando', 'bg-sky-500/15 text-sky-200'], REVISION: ['Por revisar', 'bg-amber-500/15 text-amber-200'], APLICADO: ['Aplicado', 'bg-emerald-500/15 text-emerald-200'], DESCARTADO: ['Descartado', 'bg-gray-700 text-gray-300'] };

// Conteo físico pensado para el celular: lista por zona, cantidades grandes y guardado al instante.
export default function ConteoFisico({ supervisor }: { supervisor: boolean }) {
  const [lista, setLista] = useState<Conteo[] | null>(null);
  const [abierto, setAbierto] = useState<Conteo | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [nuevo, setNuevo] = useState({ nombre: '', incluir: 'TODO' });

  const fallar = useCallback((e: any, d: string) => { setError(mensaje(e, d)); setAviso(''); }, []);
  const avisar = useCallback((t: string) => { setAviso(t); setError(''); setTimeout(() => setAviso(''), 4000); }, []);
  const cargar = useCallback(() => api.get('/inventario/conteos').then((r) => setLista(r.data)).catch((e) => fallar(e, 'No se pudieron cargar los conteos')), [fallar]);
  useEffect(() => { void cargar(); }, [cargar]);
  const abrir = async (id: string) => { try { setAbierto((await api.get(`/inventario/conteos/${id}`)).data); setError(''); } catch (e) { fallar(e, 'No se pudo abrir el conteo'); } };

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    try { const r = await api.post('/inventario/conteos', nuevo); setNuevo({ nombre: '', incluir: 'TODO' }); setAbierto(r.data); await cargar(); } catch (err) { fallar(err, 'No se pudo crear el conteo'); }
  };

  const mensajes = <>
    {error && <p role="alert" className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
    {aviso && <p role="status" className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">{aviso}</p>}
  </>;

  if (abierto) return <div className="space-y-3">
    <button type="button" onClick={() => { setAbierto(null); void cargar(); }} className="flex items-center gap-1 text-sm text-gray-300"><ArrowLeft size={16} /> Todos los conteos</button>
    {mensajes}
    {abierto.estado === 'ABIERTO'
      ? <Contar conteo={abierto} supervisor={supervisor} fallar={fallar} alEnviar={() => { avisar('Conteo enviado a revisión. ¡Gracias!'); setAbierto(null); void cargar(); }} />
      : <Revisar conteo={abierto} supervisor={supervisor} fallar={fallar} alCambiar={async (t) => { avisar(t); await cargar(); await abrir(abierto.id); }} />}
  </div>;

  return <div className="space-y-4">
    {mensajes}
    {supervisor && <form onSubmit={crear} className="space-y-2 rounded-2xl border border-gray-800 bg-gray-900 p-4">
      <p className="flex items-center gap-2 font-semibold"><Plus size={18} className="text-orange-300" /> Nuevo conteo</p>
      <input aria-label="Nombre del conteo" placeholder="Zona o nombre: Bodega, Nevera bebidas…" maxLength={120} value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} className={`${campo} w-full`} />
      <div className="flex flex-wrap gap-2">
        <select aria-label="Qué contar" value={nuevo.incluir} onChange={(e) => setNuevo({ ...nuevo, incluir: e.target.value })} className={`${campo} flex-1`}>
          <option value="TODO">Insumos y productos</option><option value="INSUMOS">Solo insumos</option><option value="PRODUCTOS">Solo productos</option>
        </select>
        <button type="submit" disabled={nuevo.nombre.trim().length < 2} className="rounded-xl bg-orange-500 px-5 py-2 font-bold disabled:opacity-40">Crear</button>
      </div>
      <p className="text-xs text-gray-500">Quien cuenta no ve la existencia del sistema: así el conteo es real. Tú revisas las diferencias antes de aplicarlas.</p>
    </form>}
    {!lista ? <p className="text-sm text-gray-400">Cargando…</p> : lista.length === 0
      ? <p className="rounded-2xl border border-gray-800 p-6 text-center text-sm text-gray-400">{supervisor ? 'Aún no hay conteos. Crea uno por zona del local.' : 'No hay conteos abiertos. Pídele al administrador que cree uno.'}</p>
      : <ul className="space-y-2">{lista.map((c) => <li key={c.id}>
        <button type="button" onClick={() => void abrir(c.id)} className="w-full rounded-2xl border border-gray-800 bg-gray-900 p-4 text-left active:bg-gray-800">
          <span className="flex items-center gap-2"><ClipboardList size={18} className="text-orange-300" /><b className="flex-1">{c.nombre}</b><span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO[c.estado][1]}`}>{ESTADO[c.estado][0]}</span></span>
          <span className="mt-2 block h-2 overflow-hidden rounded-full bg-gray-800"><span className="block h-full bg-orange-500" style={{ width: `${c.resumen.total ? (c.resumen.contados / c.resumen.total) * 100 : 0}%` }} /></span>
          <span className="mt-1 block text-xs text-gray-400">{c.resumen.contados} de {c.resumen.total} contados · {new Date(c.creadoEn).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })}
            {supervisor && c.resumen.neto !== undefined && c.resumen.contados > 0 ? ` · diferencia ${pesos(c.resumen.neto)}` : ''}</span>
        </button>
      </li>)}</ul>}
  </div>;
}

function Contar({ conteo, supervisor, fallar, alEnviar }: { conteo: Conteo; supervisor: boolean; fallar: (e: any, d: string) => void; alEnviar: () => void }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [items, setItems] = useState<Item[]>(conteo.items ?? []);
  const [buscar, setBuscar] = useState('');
  const [filtro, setFiltro] = useState<'PENDIENTES' | 'CONTADOS' | 'TODOS'>('PENDIENTES');
  const [valores, setValores] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState<string | null>(null);
  const [nota, setNota] = useState('');
  const entradas = useRef<Record<string, HTMLInputElement | null>>({});
  const contados = items.filter((i) => i.contado !== null).length;

  const visibles = useMemo(() => {
    const q = buscar.trim().toLowerCase();
    return items.filter((i) => (filtro === 'TODOS' || (filtro === 'PENDIENTES') === (i.contado === null)) && (!q || i.nombre.toLowerCase().includes(q) || i.codigo === buscar.trim()));
  }, [items, buscar, filtro]);
  const grupos = useMemo(() => { const m = new Map<string, Item[]>(); for (const i of visibles) m.set(i.grupo, [...(m.get(i.grupo) ?? []), i]); return [...m]; }, [visibles]);

  const guardar = async (i: Item) => {
    const texto = (valores[i.k] ?? '').trim().replace(',', '.');
    if (texto === '' && i.contado === null) return;
    if (texto !== '' && Number(texto) === i.contado) return;
    setGuardando(i.k);
    try {
      const r = await api.post(`/inventario/conteos/${conteo.id}/contar`, { k: i.k, cantidad: texto === '' ? null : Number(texto) });
      setItems((xs) => xs.map((x) => (x.k === i.k ? { ...x, ...r.data.item } : x)));
      setValores((v) => { const n = { ...v }; delete n[i.k]; return n; });
      // Pasa al siguiente pendiente para seguir contando sin tocar la pantalla.
      const siguiente = visibles[visibles.findIndex((x) => x.k === i.k) + 1];
      if (siguiente) entradas.current[siguiente.k]?.focus();
    } catch (e) { fallar(e, 'No se pudo guardar la cantidad'); }
    finally { setGuardando(null); }
  };

  const enviar = async () => {
    const faltan = items.length - contados;
    if (!(await confirmar(faltan ? `Faltan ${faltan} por contar. ¿Enviar así a revisión?` : '¿Enviar el conteo a revisión?'))) return;
    try { await api.post(`/inventario/conteos/${conteo.id}/enviar`, { nota }); alEnviar(); } catch (e) { fallar(e, 'No se pudo enviar'); }
  };

  return <div className="space-y-3 pb-28">{dialogo}
    <header>
      <h2 className="text-xl font-bold">{conteo.nombre}</h2>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-800"><div className="h-full bg-orange-500 transition-[width]" style={{ width: `${items.length ? (contados / items.length) * 100 : 0}%` }} /></div>
      <p className="mt-1 text-xs text-gray-400">{contados} de {items.length} contados. Escribe lo que ves en el estante, no lo que crees que hay.</p>
    </header>
    <div className="sticky top-0 z-10 -mx-1 space-y-2 bg-gray-950/95 px-1 py-2 backdrop-blur">
      <label className="relative block"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
        <input aria-label="Buscar por nombre o código de barras" placeholder="Buscar o escanear código" value={buscar} onChange={(e) => setBuscar(e.target.value)} className={`${campo} w-full pl-9`} /></label>
      <div className="flex gap-2" role="tablist">{(['PENDIENTES', 'CONTADOS', 'TODOS'] as const).map((f) =>
        <button key={f} type="button" role="tab" aria-selected={filtro === f} onClick={() => setFiltro(f)} className={`flex-1 rounded-xl py-2 text-sm font-semibold ${filtro === f ? 'bg-orange-500 text-white' : 'bg-gray-800 text-gray-300'}`}>{f === 'PENDIENTES' ? `Faltan (${items.length - contados})` : f === 'CONTADOS' ? `Contados (${contados})` : 'Todos'}</button>)}</div>
    </div>
    {grupos.length === 0 && <p className="rounded-2xl border border-gray-800 p-6 text-center text-sm text-gray-400">{filtro === 'PENDIENTES' && !buscar ? '¡Todo contado! Ya puedes enviarlo.' : 'No hay nada que coincida.'}</p>}
    {grupos.map(([grupo, lista]) => <section key={grupo}>
      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{grupo}</h3>
      <ul className="divide-y divide-gray-800 overflow-hidden rounded-2xl border border-gray-800 bg-gray-900">{lista.map((i) => <li key={i.k} className="flex items-center gap-3 p-3">
        <div className="min-w-0 flex-1"><p className="truncate font-semibold">{i.nombre}</p>
          <p className="text-xs text-gray-500">{i.contado !== null ? <span className="text-emerald-300"><Check size={12} className="inline" /> {num(i.contado)} {i.unidad}{i.por ? ` · ${i.por}` : ''}</span> : `en ${i.unidad}`}</p></div>
        <input ref={(el) => { entradas.current[i.k] = el; }} aria-label={`Cantidad de ${i.nombre} en ${i.unidad}`} inputMode={i.tipo === 'PRODUCTO' ? 'numeric' : 'decimal'} enterKeyHint="next" placeholder={i.contado !== null ? num(i.contado) : '0'}
          value={valores[i.k] ?? ''} onChange={(e) => setValores({ ...valores, [i.k]: e.target.value.replace(/[^0-9.,]/g, '') })}
          onBlur={() => void guardar(i)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void guardar(i); } }}
          className={`${campo} h-12 w-28 text-right text-lg tabular-nums ${guardando === i.k ? 'opacity-50' : ''}`} />
      </li>)}</ul>
    </section>)}
    <div className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-800 bg-gray-950/95 p-3 backdrop-blur" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
      <div className="mx-auto flex max-w-2xl gap-2">
        <input aria-label="Nota para quien revisa" placeholder="Nota (opcional)" maxLength={500} value={nota} onChange={(e) => setNota(e.target.value)} className={`${campo} min-w-0 flex-1 text-sm`} />
        <button type="button" disabled={!contados} onClick={() => void enviar()} className="flex items-center gap-2 rounded-xl bg-orange-500 px-4 font-bold disabled:opacity-40"><Send size={16} /> Enviar</button>
      </div>
      {supervisor && <p className="mx-auto mt-1 max-w-2xl text-center text-[11px] text-gray-500">Al enviarlo verás las diferencias con el sistema antes de aplicarlas.</p>}
    </div>
  </div>;
}

function Revisar({ conteo, supervisor, fallar, alCambiar }: { conteo: Conteo; supervisor: boolean; fallar: (e: any, d: string) => void; alCambiar: (t: string) => Promise<void> }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [soloDif, setSoloDif] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const items = (conteo.items ?? []).filter((i) => !soloDif || (i.diferencia && i.diferencia.cantidad !== 0));
  const r = conteo.resumen;
  const accion = async (ruta: string, pregunta: string, listo: string) => {
    if (!(await confirmar(pregunta))) return;
    setOcupado(true);
    try { await api.post(`/inventario/conteos/${conteo.id}/${ruta}`); await alCambiar(listo); } catch (e) { fallar(e, 'No se pudo completar'); }
    finally { setOcupado(false); }
  };
  if (!supervisor) return <p className="rounded-2xl border border-gray-800 p-6 text-center text-sm text-gray-400">Este conteo ya se envió ({ESTADO[conteo.estado][0].toLowerCase()}). El administrador revisa las diferencias.</p>;
  return <div className="space-y-3">{dialogo}
    <header className="flex flex-wrap items-center gap-2"><h2 className="flex-1 text-xl font-bold">{conteo.nombre}</h2><span className={`rounded-full px-2 py-0.5 text-xs ${ESTADO[conteo.estado][1]}`}>{ESTADO[conteo.estado][0]}</span></header>
    {conteo.nota && <p className="rounded-xl border border-gray-800 bg-gray-900 p-3 text-sm text-gray-300">Nota: {conteo.nota}</p>}
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <Dato t="Contados" v={`${r.contados} de ${r.total}`} />
      <Dato t="Faltante" v={pesos(-(r.faltante ?? 0))} c="text-red-300" />
      <Dato t="Sobrante" v={pesos(r.sobrante ?? 0)} c="text-sky-300" />
      <Dato t="Diferencia neta" v={pesos(r.neto ?? 0)} c={(r.neto ?? 0) < 0 ? 'text-red-300' : 'text-emerald-300'} />
    </div>
    <label className="flex items-center gap-2 text-sm text-gray-300"><input type="checkbox" checked={soloDif} onChange={(e) => setSoloDif(e.target.checked)} /> Ver solo los que tienen diferencia ({r.conDiferencia ?? 0})</label>
    <div className="overflow-x-auto rounded-2xl border border-gray-800"><table className="w-full min-w-[480px] text-sm">
      <thead className="bg-gray-900 text-left text-xs uppercase text-gray-400"><tr><th className="p-2">Producto</th><th className="p-2 text-right">Sistema</th><th className="p-2 text-right">Contado</th><th className="p-2 text-right">Dif.</th><th className="p-2 text-right">Valor</th></tr></thead>
      <tbody className="divide-y divide-gray-800 tabular-nums">{items.map((i) => <tr key={i.k} className={i.contado === null ? 'text-gray-500' : ''}>
        <td className="p-2">{i.nombre}<span className="block text-xs text-gray-500">{i.grupo}{i.por ? ` · contó ${i.por}` : ''}</span></td>
        <td className="p-2 text-right">{i.alContar != null ? num(i.alContar) : num(i.esperado ?? 0)}</td>
        <td className="p-2 text-right">{i.contado === null ? 'sin contar' : `${num(i.contado)} ${i.unidad}`}</td>
        <td className={`p-2 text-right font-semibold ${!i.diferencia || i.diferencia.cantidad === 0 ? '' : i.diferencia.cantidad < 0 ? 'text-red-300' : 'text-sky-300'}`}>{i.diferencia ? `${i.diferencia.cantidad > 0 ? '+' : ''}${num(i.diferencia.cantidad)}` : '—'}</td>
        <td className="whitespace-nowrap p-2 text-right">{i.diferencia ? pesos(i.diferencia.valor) : '—'}</td>
      </tr>)}</tbody>
    </table>{items.length === 0 && <p className="p-6 text-center text-sm text-gray-400">{soloDif ? 'Todo cuadra: no hay diferencias.' : 'Sin productos.'}</p>}</div>
    {(conteo.estado === 'REVISION' || conteo.estado === 'ABIERTO') && <div className="flex flex-wrap gap-2">
      <button type="button" disabled={ocupado} onClick={() => void accion('aplicar', `¿Aplicar ${r.conDiferencia ?? 0} ajustes de inventario? Los productos sin contar no cambian.`, 'Ajustes aplicados al inventario')} className="flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2 font-bold disabled:opacity-40"><Check size={16} /> Aplicar ajustes</button>
      <button type="button" disabled={ocupado} onClick={() => void accion('reabrir', '¿Reabrir para seguir contando?', 'Conteo reabierto')} className="flex items-center gap-2 rounded-xl border border-gray-600 px-4 py-2 text-sm"><RotateCcw size={16} /> Seguir contando</button>
      <button type="button" disabled={ocupado} onClick={() => void accion('descartar', '¿Descartar este conteo? No se cambiará el inventario.', 'Conteo descartado')} className="flex items-center gap-2 rounded-xl border border-red-500/40 px-4 py-2 text-sm text-red-200"><Trash2 size={16} /> Descartar</button>
    </div>}
  </div>;
}

function Dato({ t, v, c = '' }: { t: string; v: string; c?: string }) {
  return <div className="rounded-2xl border border-gray-800 bg-gray-900 p-3"><p className="text-xs text-gray-400">{t}</p><p className={`text-lg font-bold tabular-nums ${c}`}>{v}</p></div>;
}
