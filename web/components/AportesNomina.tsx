'use client';
import { useState } from 'react';
import api from '@/lib/api';

export default function AportesNomina({ onAplicar }: { onAplicar: (conceptos: any[]) => void }) {
  const [base, setBase] = useState('');
  const [revisado, setRevisado] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <section className="space-y-3 rounded-xl border border-orange-800 bg-gray-900 p-4">
    <h3 className="font-semibold">Calcular salud y pensión del trabajador</h3>
    <p className="text-sm text-gray-300">Para dependientes ordinarios: 4% de salud y 4% de pensión. Indica el IBC de esta quincena o período, incluyendo los conceptos salariales que correspondan y excluyendo el auxilio de transporte. No uses el total neto ni el salario con auxilio incluido.</p>
    <label className="block">IBC del período (COP)<input type="number" min="0.01" step="0.01" value={base} onChange={e => { setBase(e.target.value); setRevisado(false); }} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 p-2" /></label>
    <label className="flex gap-2 text-sm"><input type="checkbox" checked={revisado} onChange={e => setRevisado(e.target.checked)} />Confirmé el IBC y que a este trabajador le aplican ambos aportes ordinarios. Revisaré las demás novedades y retenciones.</label>
    <button type="button" disabled={busy || !revisado || !(Number(base) > 0)} className="rounded-lg bg-orange-600 px-4 py-2 disabled:opacity-40" onClick={async () => {
      setBusy(true); setError('');
      try { const r = await api.post('/personal/aportes/preparar', { baseCotizacion: base }); onAplicar(r.data.conceptos); }
      catch (e: any) { setError(String(e.response?.data?.message || 'No se pudieron calcular los aportes')); }
      finally { setBusy(false); }
    }}>{busy ? 'Calculando…' : 'Agregar salud y pensión al período'}</button>
    <p className="text-xs text-gray-400">No incluye aportes patronales, prestaciones, fondo de solidaridad ni casos especiales. Esos valores requieren su liquidación y registro correspondientes. Esta acción prepara conceptos; no registra un pago ni gira dinero.</p>
    {error && <p role="alert" className="text-red-300">{error}</p>}
  </section>;
}
