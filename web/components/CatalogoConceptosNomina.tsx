'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { iniciarGuardado, terminarCarga } from '@/lib/cargas';

export default function CatalogoConceptosNomina({ catalogo, onGuardado }: { catalogo: any; onGuardado: () => Promise<void> }) {
  const [lista, setLista] = useState<any[]>([]), [busy, setBusy] = useState(false), [mensaje, setMensaje] = useState('');
  useEffect(() => { setLista((catalogo?.conceptos || []).map((c: any) => ({ ...c }))); }, [catalogo]);
  const cambiar = (i: number, campo: string, valor: any) => setLista(xs => xs.map((x, j) => j === i ? { ...x, [campo]: valor } : x));
  const control = 'w-full min-w-0 rounded-lg border border-gray-700 bg-gray-950 p-2 text-sm';
  return <details className="rounded-xl border border-gray-800 bg-gray-900 p-4">
    <summary className="cursor-pointer font-semibold">Catálogo de conceptos y códigos de nómina</summary>
    <p className="my-3 text-sm text-gray-400">Códigos internos de esta empresa y sede, editables por el administrador. No son códigos DIAN ni códigos PUC. Cambiarlos aquí no modifica comprobantes ya emitidos. Salud y pensión conservan su cálculo mediante el asistente.</p>
    <fieldset disabled={busy} className="space-y-3">
      {lista.map((c, i) => <div key={i} className="grid gap-3 rounded-xl border border-gray-800 p-3 sm:grid-cols-2">
        <label className="text-sm">Código<input className={control} maxLength={12} value={c.codigo} onChange={e => cambiar(i, 'codigo', e.target.value.toUpperCase())} /></label>
        <label className="text-sm">Nombre del concepto<input className={control} maxLength={200} readOnly={!!c.codigoLegal} value={c.nombre} onChange={e => cambiar(i, 'nombre', e.target.value)} /></label>
        <label className="text-sm">Tipo<select className={control} value={c.tipo} disabled={!!c.codigoLegal} onChange={e => cambiar(i, 'tipo', e.target.value)}><option value="DEVENGADO">Devengado</option><option value="DEDUCCION">Deducción</option></select></label>
        <label className="text-sm">Unidad<select className={control} value={c.unidad} onChange={e => cambiar(i, 'unidad', e.target.value)}><option value="">Sin unidad</option><option value="DIA">Días</option><option value="HORA">Horas</option><option value="UNIDAD">Unidades</option></select></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={c.activo} onChange={e => cambiar(i, 'activo', e.target.checked)} />Disponible para nuevos períodos</label>
        {!c.codigoLegal && <button type="button" className="justify-self-start text-sm text-red-300" onClick={() => setLista(xs => xs.filter((_, j) => j !== i))}>Quitar del catálogo</button>}
      </div>)}
      <div className="flex flex-wrap gap-3"><button type="button" onClick={() => setLista(xs => [...xs, { codigo: '', nombre: '', tipo: 'DEVENGADO', unidad: '', activo: true }])} className="rounded-lg border border-gray-700 px-4 py-2">Agregar concepto</button>
        <button type="button" disabled={busy} className="rounded-lg bg-orange-600 px-4 py-2 disabled:opacity-40" onClick={async () => {
          setBusy(true); setMensaje(''); const carga = iniciarGuardado();
          try { await api.post('/personal/conceptos-nomina', { version: catalogo?.version || 0, conceptos: lista }); await onGuardado(); setMensaje('Catálogo guardado. Se aplicará a los nuevos períodos.'); }
          catch (e: any) { setMensaje(String(e.response?.data?.message || 'No se pudo guardar el catálogo')); }
          finally { terminarCarga(carga); setBusy(false); }
        }}>{busy ? 'Guardando…' : 'Guardar catálogo'}</button></div>
    </fieldset>
    {mensaje && <p role="status" className="mt-3 text-sm text-orange-300">{mensaje}</p>}
  </details>;
}
