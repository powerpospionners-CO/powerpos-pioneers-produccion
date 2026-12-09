'use client';
import { FormEvent, useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { useAuthStore } from '@/store/authStore';

const mesActual = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()).slice(0, 7);
const nombreMes = (mes: string) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^./, (c) => c.toUpperCase());

type Avance = { mes: string; meta: number; ventas: number; cantidad: number };

// Lo que ve el distribuidor: su meta del mes y cuánto lleva, calculado en el servidor.
function AvanceMeta({ id }: { id: number }) {
  const [mes, setMes] = useState(mesActual);
  const [avance, setAvance] = useState<Avance | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let activo = true;
    setError('');
    const cargar = () => api.get(`/distribuidores/metas/${id}/avance`, { params: { mes } }).then((r) => { if (activo) setAvance(r.data); }).catch(() => { if (activo) setError('No se pudo consultar tu meta.'); });
    setAvance(null); void cargar();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void cargar(); }, 60000);
    return () => { activo = false; clearInterval(timer); };
  }, [id, mes]);

  const pct = avance && avance.meta > 0 ? Math.min(100, (avance.ventas / avance.meta) * 100) : 0;
  const falta = avance ? Math.max(0, avance.meta - avance.ventas) : 0;
  return <section aria-label="Tu meta del mes" className="rounded-2xl border border-orange-500/30 bg-gradient-to-br from-orange-500/10 to-gray-900 p-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-bold"><Target size={20} className="text-orange-300" /> Tu meta de {nombreMes(mes).toLowerCase()}</h2>
      <label className="text-xs text-gray-400">Mes<input type="month" aria-label="Mes de la meta" value={mes} max={mesActual()} onChange={(e) => e.target.value && setMes(e.target.value)} className="ml-2 rounded-lg border border-gray-700 bg-gray-950 px-2 py-1 text-sm text-white" /></label>
    </div>
    {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : !avance ? <p className="mt-3 text-sm text-gray-400">Consultando…</p> : <>
      <div className="mt-3 flex flex-wrap items-end gap-x-6 gap-y-1">
        <p><span className="block text-xs text-gray-400">Vendido y entregado</span><strong className="text-2xl tabular-nums">{moneda(avance.ventas)}</strong> <span className="text-xs text-gray-400">{avance.cantidad} venta(s)</span></p>
        <p><span className="block text-xs text-gray-400">Meta</span><strong className="text-2xl tabular-nums text-orange-300">{avance.meta > 0 ? moneda(avance.meta) : 'Sin meta'}</strong></p>
      </div>
      {avance.meta > 0 ? <>
        <div className="mt-3 h-3 overflow-hidden rounded-full bg-gray-800" role="progressbar" aria-label="Avance de la meta" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
          <div className={`h-full rounded-full ${pct >= 100 ? 'bg-emerald-400' : 'bg-orange-400'}`} style={{ width: `${pct}%` }} />
        </div>
        <p className="mt-2 text-sm font-semibold">{pct >= 100 ? <span className="text-emerald-300">¡Cumpliste la meta del mes!</span> : <span className="text-gray-200">Llevas el {Math.floor(pct)}%. Te faltan {moneda(falta)}.</span>}</p>
      </> : <p className="mt-2 text-sm text-gray-400">Aún no tienes una meta para este mes.</p>}
      <p className="mt-2 text-xs text-gray-500">Cuenta los pedidos entregados en el mes, después de descuentos. No es el valor de tu comisión ni sustituye la liquidación.</p>
    </>}
  </section>;
}

export default function MetaDistribuidor({ distribuidores }: { distribuidores?: { id: number; nombre: string }[]; pedidos?: unknown[] }) {
  const u = useAuthStore(s => s.usuario);
  const admin = u?.rol === 'ADMIN_EMPRESA';
  const distribuidor = u?.rol === 'DISTRIBUIDOR';
  const [id, setId] = useState(distribuidor ? u?.distribuidorId || 0 : 0);
  const [mes, setMes] = useState(mesActual);
  const [meta, setMeta] = useState<any>(null), [busy, setBusy] = useState(false), [error, setError] = useState(''), [mensaje, setMensaje] = useState('');
  useEffect(() => { if (distribuidor) return; setMeta(null); setError(''); setMensaje(''); if (!id) return; let activo = true; setBusy(true); api.get(`/distribuidores/metas/${id}`, { params: { mes } }).then(r => { if (activo) setMeta(r.data); }).catch(() => { if (activo) setError('No se pudo consultar la meta. Verifica la sede seleccionada.'); }).finally(() => { if (activo) setBusy(false); }); return () => { activo = false; }; }, [id, mes, distribuidor]);
  if (distribuidor) return id ? <AvanceMeta id={id} /> : null;
  const guardar = async (e: FormEvent<HTMLFormElement>) => { e.preventDefault(); if (!meta) return; const f = new FormData(e.currentTarget); setBusy(true); setError(''); try { const { data } = await api.patch(`/distribuidores/metas/${id}`, { mes, monto: f.get('monto'), version: meta.version }); setMeta(data); setMensaje('Meta guardada. El distribuidor ya la ve en su inicio. No modifica la comisión ni genera pagos.'); } catch(e: any) { setError(String(e.response?.data?.message || 'No se confirmó el cambio. Consulta de nuevo antes de repetirlo.')); } finally { setBusy(false); } };
  return <details className="rounded-xl border border-gray-700 p-4"><summary className="cursor-pointer font-bold text-orange-300">Meta comercial mensual</summary><div className="mt-3 space-y-3">{distribuidores && <label className="block text-sm">Distribuidor<select className="ml-3 rounded bg-gray-900 p-2" value={id} onChange={e => setId(Number(e.target.value))}><option value="0">Selecciona un distribuidor</option>{distribuidores.map(d => <option value={d.id} key={d.id}>{d.nombre}</option>)}</select></label>}<label className="block text-sm">Mes<input type="month" required className="ml-3 rounded border border-gray-700 bg-gray-900 p-2" value={mes} onChange={e => setMes(e.target.value)}/></label>{error && <p role="alert" className="text-sm text-red-300">{error}</p>}{mensaje && <p role="status" className="text-sm text-green-300">{mensaje}</p>}{meta && <><p className="text-lg font-bold">Meta: {meta.monto > 0 ? moneda(meta.monto) : 'Sin meta configurada'}</p>{admin ? <form key={`${id}:${mes}:${meta.version}`} onSubmit={guardar} className="flex flex-wrap items-end gap-3"><label className="text-sm">Meta de ventas en COP<input required disabled={busy} name="monto" type="number" min="0" max="999999999" step="0.01" defaultValue={meta.monto} className="ml-3 rounded border border-gray-700 bg-gray-900 p-2"/></label><button className="pp-button" disabled={busy}>Guardar meta</button><small className="text-gray-400">Cero quita la meta de ese mes. No cambia comisiones ni saldos.</small></form> : <p className="text-xs text-gray-400">Solo el administrador cambia la meta.</p>}</>}{busy && <p role="status" className="text-sm text-gray-400">Consultando…</p>}</div></details>;
}
