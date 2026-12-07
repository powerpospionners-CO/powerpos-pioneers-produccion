'use client';

import { moneda } from '@/lib/formato';
import { partesIguales, totalesPorPersona, type Cuenta } from '@/lib/mesas';

// Reparte la cuenta de una mesa: cada producto a una persona (y cada una paga lo suyo),
// o el total en partes iguales con un pago por persona.
export default function DividirCuenta({ cuenta, ocupado, puedeCobrar, onAsignar, onSeparar, onCobrarLineas, onPartesIguales }: {
  cuenta: Cuenta;
  ocupado: boolean;
  puedeCobrar: boolean;
  onAsignar: (lineaId: string, persona: number | null) => void;
  onSeparar: (lineaId: string) => void;
  onCobrarLineas: (ids: string[]) => void;
  onPartesIguales: (montos: number[]) => void;
}) {
  const n = cuenta.personas;
  const pendientes = cuenta.lineas.filter((l) => !l.anulada && l.pagada === null);
  const totales = totalesPorPersona(cuenta.lineas, n);
  const iguales = partesIguales(cuenta.total, n);
  const personas = Array.from({ length: n }, (_, i) => i + 1);

  return <div className="space-y-3 rounded-lg border border-fuchsia-500/30 bg-fuchsia-500/5 p-3">
    <div>
      <p className="font-semibold text-fuchsia-100">Dividir la cuenta</p>
      <p className="text-xs text-gray-400">Toca el número de la persona que paga cada producto. Para repartir varias unidades (ej. 3 cervezas), sepáralas primero.</p>
    </div>

    <ul className="space-y-2 text-sm">
      {pendientes.map((l) => <li key={l.id} className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <span>{l.cantidad} × {l.nombre}</span>
          <span className="flex items-center gap-2">
            <span className="tabular-nums text-gray-300">{moneda(l.cantidad * l.precioUnitario)}</span>
            {l.cantidad > 1 && <button type="button" disabled={ocupado} onClick={() => onSeparar(l.id)} className="rounded border border-gray-600 px-2 py-0.5 text-xs text-gray-200 disabled:opacity-40">Separar</button>}
          </span>
        </div>
        <div className="flex flex-wrap gap-1" role="group" aria-label={`Quién paga ${l.nombre}`}>
          {personas.map((p) => <button key={p} type="button" disabled={ocupado} aria-pressed={l.persona === p} onClick={() => onAsignar(l.id, l.persona === p ? null : p)}
            className={`h-8 min-w-8 rounded-full px-2 text-xs font-bold disabled:opacity-40 ${l.persona === p ? 'bg-fuchsia-600 text-white' : 'bg-gray-800 text-gray-300'}`}>P{p}</button>)}
        </div>
      </li>)}
    </ul>

    <div className="space-y-1 border-t border-gray-800 pt-2 text-sm">
      {personas.filter((p) => totales[p] > 0).map((p) => {
        const ids = pendientes.filter((l) => l.persona === p).map((l) => l.id);
        return <div key={p} className="flex items-center justify-between gap-2">
          <span>Persona {p}</span>
          <span className="flex items-center gap-2">
            <span className="tabular-nums font-semibold">{moneda(totales[p])}</span>
            {puedeCobrar && <button type="button" disabled={ocupado} onClick={() => onCobrarLineas(ids)} className="rounded-lg bg-green-600 px-3 py-1 text-xs font-bold text-white disabled:opacity-40">Cobrar P{p}</button>}
          </span>
        </div>;
      })}
      {totales[0] > 0 && <p className="flex justify-between text-gray-400"><span>Sin asignar</span><span className="tabular-nums">{moneda(totales[0])}</span></p>}
    </div>

    {n > 1 && cuenta.total > 0 && <div className="border-t border-gray-800 pt-2">
      <p className="text-sm text-gray-300">Partes iguales: {iguales.every((x) => x === iguales[0]) ? `${moneda(iguales[0])} cada una` : `${moneda(iguales[0])} (la última ${moneda(iguales[n - 1])})`}</p>
      {puedeCobrar && (n <= 5
        ? <button type="button" disabled={ocupado} onClick={() => onPartesIguales(iguales)} className="mt-1 rounded-lg bg-green-700 px-3 py-2 text-sm font-bold text-white disabled:opacity-40">Cobrar todo en {n} partes iguales</button>
        : <p className="text-xs text-gray-400">Un cobro admite hasta 5 medios de pago: con más personas, asigna los productos o junta los pagos del mismo medio.</p>)}
    </div>}
  </div>;
}
