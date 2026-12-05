'use client';
import { useEffect, useState } from 'react';
import { Star, Search } from 'lucide-react';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { moneda } from '@/lib/formato';
type Item = { key: string; nombre: string; precio: number };
export default function AccesosRapidosPOS<T extends Item>({ items, agregar, buscar, bloqueado }: { items: T[]; agregar: (item: T) => void; buscar: (nombre: string) => void; bloqueado: boolean }) {
  const u = useAuthStore(s => s.usuario);
  const clave = `powerpos:favoritos-pos:${u?.empresaId}:${u?.sucursalId}:${u?.id}`;
  const [guardados, setGuardados] = useState<{ clave: string; ids: string[] }>({ clave: '', ids: [] });
  const [filtro, setFiltro] = useState('');
  const [error, setError] = useState('');
  const [masVendidos, setMasVendidos] = useState<{ nombre: string; cantidad: number }[]>([]);
  useEffect(() => {
    try { const ids = JSON.parse(localStorage.getItem(clave) || '[]'); if (!Array.isArray(ids) || ids.some(x => typeof x !== 'string')) throw Error(); setGuardados({ clave, ids: ids.slice(0, 50) }); setError(''); }
    catch { setGuardados({ clave, ids: [] }); setError('No se pudieron leer los favoritos de este equipo. No se modificaron los datos guardados.'); }
    setMasVendidos([]);
    let activo = true;
    if (['ADMIN_EMPRESA', 'GERENTE'].includes(u?.rol || '')) api.get('/pedidos/estadisticas').then(r => { if (activo && Array.isArray(r.data.productosMasVendidos)) setMasVendidos(r.data.productosMasVendidos.slice(0, 6)); }).catch(() => undefined);
    return () => { activo = false; };
  }, [clave, u?.rol]);
  const ids = guardados.clave === clave ? guardados.ids : [];
  const alternar = (id: string) => {
    const nuevos = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id].slice(-50);
    try { localStorage.setItem(clave, JSON.stringify(nuevos)); setGuardados({ clave, ids: nuevos }); setError(''); }
    catch { setError('No se pudieron guardar los favoritos en este equipo.'); }
  };
  return <div className="mb-4 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-400"><span>F2: buscar · F4: ir a cobrar</span><details className="relative"><summary className="cursor-pointer text-orange-300">Organizar favoritos</summary><div className="mt-2 max-h-64 space-y-2 overflow-auto rounded-xl border border-gray-700 bg-gray-950 p-3"><label className="flex items-center gap-2"><Search size={15}/><input aria-label="Buscar producto para favoritos" placeholder="Nombre del producto" className="w-full rounded bg-gray-800 p-2" value={filtro} onChange={e => setFiltro(e.target.value)}/></label>{items.filter(i => i.nombre.toLocaleLowerCase('es-CO').includes(filtro.toLocaleLowerCase('es-CO'))).slice(0, 20).map(i => <button type="button" key={i.key} aria-pressed={ids.includes(i.key)} onClick={() => alternar(i.key)} className="flex w-full items-center gap-2 rounded-lg border border-gray-700 p-2 text-left"><Star size={15} fill={ids.includes(i.key) ? 'currentColor' : 'none'} /><span>{i.nombre}</span></button>)}<p>Hasta 20 coincidencias. Los favoritos se guardan por usuario y sede en este equipo.</p></div></details></div>
    {error && <p role="alert" className="text-xs text-amber-300">{error}</p>}
    {items.some(i => ids.includes(i.key)) && <div className="flex flex-wrap gap-2">{items.filter(i => ids.includes(i.key)).slice(0, 12).map(i => <button type="button" key={i.key} disabled={bloqueado} onClick={() => agregar(i)} className="rounded-lg border border-orange-500/30 bg-orange-500/5 px-3 py-2 text-left text-xs disabled:opacity-40"><span className="block font-bold">★ {i.nombre}</span><span className="text-orange-300">{moneda(i.precio)}</span></button>)}</div>}
    {masVendidos.length > 0 && <details><summary className="cursor-pointer text-xs text-gray-400">Más vendidos · periodo del reporte</summary><p className="my-2 text-xs text-gray-500">Pulsa para buscar sus presentaciones; las cantidades provienen del reporte de ventas.</p><div className="flex flex-wrap gap-2">{masVendidos.map(i => <button type="button" className="pp-button text-xs" key={i.nombre} onClick={() => buscar(i.nombre)}>{i.nombre} · {i.cantidad}</button>)}</div></details>}
  </div>;
}
