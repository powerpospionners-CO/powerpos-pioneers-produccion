'use client';

import { use, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Minus, Plus, Receipt, ShoppingBag, UtensilsCrossed, X } from 'lucide-react';

const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
type Producto = { id: number; nombre: string; descripcion: string; precio: number; imagen: string | null };
type Categoria = { id: number; nombre: string; productos: Producto[] };
type Menu = { negocio: string; logo: string | null; mesa: number; nombreMesa: string; modo: 'CONFIRMAR' | 'DIRECTO'; categorias: Categoria[]; cuenta: { lineas: { nombre: string; cantidad: number; total: number; enCocina: boolean; pagada: boolean }[]; total: number } | null };
type Linea = { producto: Producto; cantidad: number; observacion: string };

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
const mensaje = (d: any, def: string) => (Array.isArray(d?.message) ? d.message.join('. ') : d?.message || def);

// Menú público de la mesa: el cliente escanea el QR, elige y pide sin descargar nada ni registrarse.
export default function PedirDesdeLaMesa({ params }: { params: Promise<{ empresa: string; sede: string; mesa: string }> }) {
  const { empresa, sede, mesa } = use(params);
  const ruta = `${API}/mesa-qr/${encodeURIComponent(empresa)}/${encodeURIComponent(sede)}/${encodeURIComponent(mesa)}`;
  const [codigo, setCodigo] = useState('');
  const [menu, setMenu] = useState<Menu | null>(null);
  const [error, setError] = useState('');
  const [carrito, setCarrito] = useState<Record<number, Linea>>({});
  const [abierto, setAbierto] = useState<'carrito' | 'cuenta' | null>(null);
  const [nombre, setNombre] = useState('');
  const [nota, setNota] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [listo, setListo] = useState<{ estado: string; total: number } | null>(null);
  const [categoria, setCategoria] = useState<number | null>(null);
  const secciones = useRef<Record<number, HTMLElement | null>>({});

  const cargar = useCallback(async (c: string) => {
    try {
      const r = await fetch(`${ruta}?c=${encodeURIComponent(c)}`);
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(mensaje(d, 'No se pudo abrir el menú'));
      setMenu(d); setError('');
    } catch (e: any) { setError(e.message); }
  }, [ruta]);
  useEffect(() => { const c = new URLSearchParams(window.location.search).get('c') || ''; setCodigo(c); void cargar(c); }, [cargar]);

  const lineas = Object.values(carrito);
  const unidades = lineas.reduce((s, l) => s + l.cantidad, 0);
  const total = lineas.reduce((s, l) => s + l.cantidad * l.producto.precio, 0);
  const cambiar = (p: Producto, d: number) => setCarrito((c) => {
    const actual = c[p.id]?.cantidad ?? 0;
    const n = Math.max(0, Math.min(20, actual + d));
    const sig = { ...c };
    if (n === 0) delete sig[p.id]; else sig[p.id] = { producto: p, cantidad: n, observacion: c[p.id]?.observacion ?? '' };
    return sig;
  });
  const observar = (id: number, t: string) => setCarrito((c) => (c[id] ? { ...c, [id]: { ...c[id], observacion: t } } : c));

  const pedir = async () => {
    if (!lineas.length || enviando) return;
    setEnviando(true); setError('');
    try {
      const r = await fetch(ruta, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo, nombre, nota, items: lineas.map((l) => ({ productoId: l.producto.id, cantidad: l.cantidad, observacion: l.observacion })) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(mensaje(d, 'No se pudo enviar el pedido'));
      setListo(d); setCarrito({}); setNota(''); setAbierto(null);
      void cargar(codigo);
    } catch (e: any) { setError(e.message); }
    finally { setEnviando(false); }
  };

  const ir = (id: number) => { setCategoria(id); secciones.current[id]?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  const productosTotales = useMemo(() => menu?.categorias.reduce((s, c) => s + c.productos.length, 0) ?? 0, [menu]);

  if (!menu) return <main className="flex min-h-dvh items-center justify-center bg-stone-50 p-6 text-center text-stone-700">
    {error ? <div className="max-w-sm rounded-2xl border border-red-200 bg-white p-6 shadow-sm"><UtensilsCrossed className="mx-auto text-red-400" /><p className="mt-3 font-semibold">{error}</p></div> : <p>Cargando el menú…</p>}
  </main>;

  return <main className="min-h-dvh bg-stone-50 pb-28 text-stone-900">
    <header className="bg-white px-4 pb-3 pt-5 shadow-sm">
      <div className="mx-auto flex max-w-xl items-center gap-3">
        {menu.logo && <img src={menu.logo} alt="" className="h-12 w-12 rounded-xl object-cover" />}
        <div className="flex-1"><h1 className="text-xl font-bold leading-tight">{menu.negocio}</h1><p className="text-sm text-stone-500">{menu.nombreMesa}</p></div>
        {menu.cuenta && menu.cuenta.lineas.length > 0 && <button type="button" onClick={() => setAbierto('cuenta')} className="flex items-center gap-1 rounded-full border border-stone-200 px-3 py-2 text-sm font-semibold"><Receipt size={16} /> Mi cuenta</button>}
      </div>
      {menu.categorias.length > 1 && <nav aria-label="Categorías" className="mx-auto mt-3 flex max-w-xl gap-2 overflow-x-auto pb-1">{menu.categorias.map((c) =>
        <button key={c.id} type="button" onClick={() => ir(c.id)} className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-semibold ${categoria === c.id ? 'bg-orange-500 text-white' : 'bg-stone-100 text-stone-700'}`}>{c.nombre}</button>)}</nav>}
    </header>

    {listo && <div role="status" className="mx-auto mt-4 max-w-xl px-4"><div className="flex gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
      <CheckCircle2 className="shrink-0 text-emerald-600" />
      <div className="flex-1"><p className="font-semibold text-emerald-900">{listo.estado === 'EN_COCINA' ? '¡Tu pedido ya está en cocina!' : '¡Pedido recibido!'}</p>
        <p className="text-sm text-emerald-800">{listo.estado === 'EN_COCINA' ? 'Te lo llevamos a la mesa.' : 'El mesero lo confirma en un momento y lo pasa a cocina.'} Total {pesos(listo.total)}.</p></div>
      <button type="button" aria-label="Cerrar aviso" onClick={() => setListo(null)}><X size={18} className="text-emerald-700" /></button>
    </div></div>}
    {error && <p role="alert" className="mx-auto mt-4 max-w-xl rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

    <div className="mx-auto max-w-xl space-y-6 px-4 pt-4">
      {productosTotales === 0 && <p className="rounded-2xl bg-white p-6 text-center text-stone-500 shadow-sm">El menú no tiene productos disponibles ahora. Pide al mesero.</p>}
      {menu.categorias.map((c) => <section key={c.id} ref={(el) => { secciones.current[c.id] = el; }} className="scroll-mt-4">
        <h2 className="mb-2 text-lg font-bold">{c.nombre}</h2>
        <ul className="space-y-2">{c.productos.map((p) => { const n = carrito[p.id]?.cantidad ?? 0; return <li key={p.id} className="flex gap-3 rounded-2xl bg-white p-3 shadow-sm">
          {p.imagen && <img src={p.imagen} alt="" loading="lazy" className="h-20 w-20 shrink-0 rounded-xl object-cover" />}
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight">{p.nombre}</p>
            {p.descripcion && <p className="mt-0.5 line-clamp-2 text-sm text-stone-500">{p.descripcion}</p>}
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="font-bold">{pesos(p.precio)}</span>
              {n === 0 ? <button type="button" onClick={() => cambiar(p, 1)} className="rounded-full bg-orange-500 px-4 py-1.5 text-sm font-bold text-white active:scale-95">Agregar</button>
                : <div className="flex items-center gap-3"><button type="button" aria-label={`Quitar un ${p.nombre}`} onClick={() => cambiar(p, -1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-stone-100 active:scale-95"><Minus size={16} /></button>
                  <b aria-live="polite" className="w-4 text-center tabular-nums">{n}</b>
                  <button type="button" aria-label={`Agregar otro ${p.nombre}`} onClick={() => cambiar(p, 1)} className="flex h-9 w-9 items-center justify-center rounded-full bg-orange-500 text-white active:scale-95"><Plus size={16} /></button></div>}
            </div>
          </div>
        </li>; })}</ul>
      </section>)}
      <p className="pb-4 text-center text-xs text-stone-400">Los precios pueden cambiar en hora feliz o promociones; el mesero te confirma el total.</p>
    </div>

    {unidades > 0 && !abierto && <div className="fixed inset-x-0 bottom-0 p-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
      <button type="button" onClick={() => setAbierto('carrito')} className="mx-auto flex w-full max-w-xl items-center gap-3 rounded-2xl bg-orange-500 px-5 py-4 font-bold text-white shadow-lg active:scale-[0.99]">
        <ShoppingBag size={20} /><span className="flex-1 text-left">Ver pedido · {unidades}</span><span>{pesos(total)}</span>
      </button>
    </div>}

    {abierto && <div className="fixed inset-0 z-20 flex items-end bg-black/40" onClick={() => setAbierto(null)}>
      <div role="dialog" aria-modal="true" aria-label={abierto === 'carrito' ? 'Tu pedido' : 'Cuenta de la mesa'} onClick={(e) => e.stopPropagation()} className="mx-auto max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-t-3xl bg-white p-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        <div className="mb-3 flex items-center"><h2 className="flex-1 text-lg font-bold">{abierto === 'carrito' ? 'Tu pedido' : 'Lo que lleva la mesa'}</h2><button type="button" aria-label="Cerrar" onClick={() => setAbierto(null)} className="rounded-full p-2"><ChevronDown /></button></div>
        {abierto === 'cuenta' && menu.cuenta ? <>
          <ul className="divide-y divide-stone-100">{menu.cuenta.lineas.map((l, i) => <li key={i} className={`flex justify-between gap-2 py-2 ${l.pagada ? 'text-stone-400 line-through' : ''}`}><span>{l.cantidad} × {l.nombre}{!l.enCocina && !l.pagada ? <span className="ml-1 text-xs text-amber-600">por enviar</span> : null}</span><span className="tabular-nums">{pesos(l.total)}</span></li>)}</ul>
          <p className="mt-3 flex justify-between border-t border-stone-200 pt-3 text-lg font-bold"><span>Por pagar</span><span>{pesos(menu.cuenta.total)}</span></p>
          <p className="mt-2 text-xs text-stone-500">Para pagar, pide la cuenta al mesero.</p>
        </> : <>
          <ul className="divide-y divide-stone-100">{lineas.map((l) => <li key={l.producto.id} className="py-3">
            <div className="flex items-center gap-3"><span className="flex-1 font-semibold">{l.producto.nombre}</span>
              <button type="button" aria-label="Quitar uno" onClick={() => cambiar(l.producto, -1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-100"><Minus size={14} /></button>
              <b className="w-4 text-center tabular-nums">{l.cantidad}</b>
              <button type="button" aria-label="Agregar uno" onClick={() => cambiar(l.producto, 1)} className="flex h-8 w-8 items-center justify-center rounded-full bg-stone-100"><Plus size={14} /></button>
              <span className="w-20 text-right tabular-nums">{pesos(l.cantidad * l.producto.precio)}</span></div>
            <input aria-label={`Indicaciones para ${l.producto.nombre}`} placeholder="Indicaciones (ej. sin cebolla)" maxLength={120} value={l.observacion} onChange={(e) => observar(l.producto.id, e.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2 text-base" />
          </li>)}</ul>
          <input aria-label="Tu nombre (opcional)" placeholder="Tu nombre (opcional)" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} className="mt-3 w-full rounded-xl border border-stone-200 px-3 py-2" />
          <input aria-label="Nota para el mesero" placeholder="Nota para el mesero (opcional)" maxLength={200} value={nota} onChange={(e) => setNota(e.target.value)} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2" />
          {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
          <button type="button" disabled={enviando || !lineas.length} onClick={() => void pedir()} className="mt-4 flex w-full items-center justify-between rounded-2xl bg-orange-500 px-5 py-4 font-bold text-white disabled:opacity-50">
            <span>{enviando ? 'Enviando…' : menu.modo === 'DIRECTO' ? 'Enviar a cocina' : 'Enviar pedido'}</span><span>{pesos(total)}</span>
          </button>
          <p className="mt-2 text-center text-xs text-stone-500">{menu.modo === 'DIRECTO' ? 'Tu pedido va directo a cocina y se suma a la cuenta de la mesa.' : 'El mesero confirma tu pedido y lo pasa a cocina.'}</p>
        </>}
      </div>
    </div>}
  </main>;
}
