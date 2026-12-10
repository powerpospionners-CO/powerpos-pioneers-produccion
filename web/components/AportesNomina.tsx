'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';

// Conceptos del catálogo que son salario y por eso forman el IBC. El auxilio de transporte y las
// prestaciones (cesantías, intereses, prima) no cotizan. Los conceptos manuales (bonos, rodamiento,
// comisiones) se suman a mano solo si son salariales.
const SALARIALES = ['SAL001', 'EXT001', 'VAC001'];
const pesos = (n: number) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);

type Concepto = { tipo: string; nombre?: string; codigo?: string; monto: string; codigoLegal?: string };

export default function AportesNomina({ onAplicar, conceptos = [] }: { onAplicar: (conceptos: any[]) => void; conceptos?: Concepto[] }) {
  const devengados = conceptos.filter((c) => c.tipo === 'DEVENGADO' && Number(c.monto) > 0);
  const salariales = devengados.filter((c) => c.codigo && SALARIALES.includes(c.codigo));
  const manuales = devengados.filter((c) => !c.codigo);
  const sugerido = Math.round(salariales.reduce((n, c) => n + Number(c.monto), 0) * 100) / 100;
  const [base, setBase] = useState('');
  const [manual, setManual] = useState(false);
  const [revisado, setRevisado] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Mientras no se escriba a mano, el IBC sigue a lo devengado en este periodo (la quincena).
  useEffect(() => { if (!manual) { setBase(sugerido > 0 ? String(sugerido) : ''); setRevisado(false); } }, [sugerido, manual]);
  const mayor = sugerido > 0 && Number(base) > sugerido * 1.05;
  return <section className="space-y-3 rounded-xl border border-orange-800 bg-gray-900 p-4">
    <h3 className="font-semibold">Calcular salud y pensión del trabajador</h3>
    <p className="text-sm text-gray-300">4% de salud y 4% de pensión sobre lo devengado <b>en este periodo</b>: si pagas quincenal, el valor de la quincena, no el del mes. Sin auxilio de transporte.</p>
    {sugerido > 0
      ? <p className="text-sm text-emerald-300">Devengado salarial de este periodo: <b>{pesos(sugerido)}</b> ({salariales.map((c) => c.nombre).join(', ')}).</p>
      : <p className="text-sm text-amber-300">Escribe primero el importe del salario básico de este periodo.</p>}
    {manuales.length > 0 && <p className="text-xs text-gray-400">No incluido: {manuales.map((c) => `${c.nombre || 'concepto'} (${pesos(Number(c.monto))})`).join(', ')}. Súmalo al IBC solo si es salarial (comisiones, bonos habituales); el rodamiento y los bonos ocasionales no cotizan.</p>}
    <label className="block">IBC del período (COP)<input type="number" min="0.01" step="0.01" value={base} onChange={e => { setBase(e.target.value); setManual(true); setRevisado(false); }} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 p-2" /></label>
    {manual && sugerido > 0 && Number(base) !== sugerido && <button type="button" className="text-sm underline" onClick={() => setManual(false)}>Volver a {pesos(sugerido)}</button>}
    {mayor && <p role="alert" className="text-sm text-amber-300">El IBC es mayor que lo devengado en el periodo. Si pagas quincenal, usa solo el valor de esta quincena o se descontará de más.</p>}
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
