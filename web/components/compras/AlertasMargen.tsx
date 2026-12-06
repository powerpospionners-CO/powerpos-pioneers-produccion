'use client';
import { useState } from 'react';
import { TrendingDown, X } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';

export type AlertaMargen = {
  productoId: number; producto: string; precio: number; costoAnterior: number | null; costoNuevo: number;
  subioPorcentaje: number | null; margenAnterior: number | null; margenNuevo: number; precioSugerido: number | null; pierde: boolean;
};

const porcentaje = (n: number) => `${n.toLocaleString('es-CO')} %`;
const precio = (n: number) => (n < 100 && !Number.isInteger(n) ? `$${n.toLocaleString('es-CO', { maximumFractionDigits: 2 })}` : moneda(n));

// Después de registrar una compra: productos a los que les subió el costo o que quedaron
// vendiéndose a pérdida, con la opción de actualizar el precio de venta en un clic.
export default function AlertasMargen({ alertas, onCerrar }: { alertas: AlertaMargen[]; onCerrar: () => void }) {
  const [hechos, setHechos] = useState<Record<number, number>>({});
  const [ocupado, setOcupado] = useState<number | null>(null);
  const [falla, setFalla] = useState('');
  if (!alertas.length) return null;

  const actualizar = async (a: AlertaMargen, nuevo: number) => {
    setOcupado(a.productoId); setFalla('');
    try {
      await api.patch(`/productos/${a.productoId}`, { precio: nuevo });
      setHechos((h) => ({ ...h, [a.productoId]: nuevo }));
    } catch (e: any) {
      setFalla(e?.response?.data?.message || `No se pudo actualizar el precio de ${a.producto}.`);
    } finally { setOcupado(null); }
  };

  return (
    <section role="alert" className="rounded-xl border border-amber-700/60 bg-amber-950/40 p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="rounded-lg bg-amber-500/15 p-2 text-amber-300"><TrendingDown size={18} /></span>
          <div>
            <h2 className="font-semibold text-amber-100">{alertas.length === 1 ? 'Este producto te deja menos ganancia' : `${alertas.length} productos te dejan menos ganancia`}</h2>
            <p className="mt-0.5 text-sm text-amber-200/80">El costo de esta compra subió o quedó por encima del precio de venta. Revisa si conviene ajustar el precio.</p>
          </div>
        </div>
        <button type="button" onClick={onCerrar} aria-label="Cerrar aviso" className="rounded-lg p-1.5 text-amber-200/70 hover:bg-amber-500/10 hover:text-amber-100"><X size={16} /></button>
      </div>
      <ul className="mt-4 space-y-2">
        {alertas.map((a) => {
          const nuevo = hechos[a.productoId];
          return (
            <li key={a.productoId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-gray-950/50 px-3 py-2.5">
              <div className="min-w-0 text-sm">
                <p className="font-medium text-white">{a.producto}</p>
                <p className="text-xs text-gray-400">
                  Costo {a.costoAnterior !== null ? <>{precio(a.costoAnterior)} → </> : ''}<span className="text-amber-200">{precio(a.costoNuevo)}</span>
                  {a.subioPorcentaje !== null && <> (+{porcentaje(a.subioPorcentaje)})</>}
                  {' · '}Precio {precio(nuevo ?? a.precio)}
                  {' · '}{nuevo !== undefined ? <>margen {porcentaje(Math.round(((nuevo - a.costoNuevo) / nuevo) * 1000) / 10)}</> : a.pierde ? <span className="font-semibold text-red-400">vendes a pérdida ({porcentaje(a.margenNuevo)})</span> : <>margen {a.margenAnterior !== null ? `${porcentaje(a.margenAnterior)} → ` : ''}{porcentaje(a.margenNuevo)}</>}
                </p>
              </div>
              {nuevo !== undefined ? (
                <span className="text-xs font-medium text-emerald-300">Precio actualizado a {precio(nuevo)}</span>
              ) : a.precioSugerido ? (
                <button type="button" disabled={ocupado !== null} onClick={() => void actualizar(a, a.precioSugerido!)} className="rounded-lg bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-orange-600 active:scale-[0.97] disabled:opacity-50">
                  {ocupado === a.productoId ? 'Guardando…' : `Subir a ${precio(a.precioSugerido)}`}
                </button>
              ) : <span className="text-xs text-gray-400">Ajusta el precio en Productos</span>}
            </li>
          );
        })}
      </ul>
      {alertas.some((a) => a.precioSugerido) && <p className="mt-3 text-xs text-amber-200/70">El precio sugerido conserva el margen que tenías antes de esta compra. Las presentaciones con precio propio se ajustan en Productos.</p>}
      {falla && <p className="mt-2 text-sm text-red-300">{falla}</p>}
    </section>
  );
}
