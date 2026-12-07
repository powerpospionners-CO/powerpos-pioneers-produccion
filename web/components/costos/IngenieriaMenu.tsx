'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { Aviso, Tarjeta, Vacio, ui } from '@/components/ui/Panel';

type Clase = 'ESTRELLA' | 'POPULAR' | 'ENIGMA' | 'PERRO';
const CLASES: { clase: Clase; emoji: string; titulo: string; resumen: string; borde: string; texto: string }[] = [
  { clase: 'ESTRELLA', emoji: '⭐', titulo: 'Estrellas', resumen: 'Se venden mucho y dejan buena ganancia.', borde: 'border-emerald-500/40', texto: 'text-emerald-400' },
  { clase: 'POPULAR', emoji: '🐄', titulo: 'Populares de poco margen', resumen: 'Se venden mucho pero dejan poco por unidad.', borde: 'border-sky-500/40', texto: 'text-sky-400' },
  { clase: 'ENIGMA', emoji: '🧩', titulo: 'Joyas escondidas', resumen: 'Dejan buena ganancia pero se venden poco.', borde: 'border-amber-500/40', texto: 'text-amber-400' },
  { clase: 'PERRO', emoji: '🐶', titulo: 'Para revisar', resumen: 'Se venden poco y dejan poco.', borde: 'border-red-500/40', texto: 'text-red-400' },
];

export default function IngenieriaMenu() {
  const [dias, setDias] = useState(30);
  const [datos, setDatos] = useState<any>(null);
  const [falla, setFalla] = useState('');
  const consultar = (d = dias) => api.get('/costos/platos', { params: { dias: d } })
    .then(({ data }) => { setDatos(data); setFalla(''); })
    .catch((e) => setFalla(e?.response?.data?.message || 'No se pudo consultar'));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void consultar(); }, []);
  const productos: any[] = datos?.productos || [];
  const sinCosto = productos.filter((p) => !p.clase).length;
  const clasificados = productos.length - sinCosto;

  return (
    <div className="space-y-6">
      <Tarjeta titulo="¿Qué hacer con cada plato?" acciones={
        <div className="flex items-end gap-2">
          <div><label className={ui.etiqueta}>Ventas de</label>
            <select className={ui.input} value={dias} onChange={(e) => { const d = Number(e.target.value); setDias(d); void consultar(d); }}>
              <option value={7}>7 días</option><option value={30}>30 días</option><option value={90}>90 días</option>
            </select>
          </div>
        </div>
      }>
        <p className="text-sm text-gray-400">
          Cada plato se compara con el resto de la carta: es <strong className="text-gray-200">popular</strong> si vende al menos el 70 % de lo que vende un plato promedio
          {datos?.menu?.umbralPopularidad != null && <> ({datos.menu.umbralPopularidad.toLocaleString('es-CO')} unidades)</>}, y es <strong className="text-gray-200">rentable</strong> si
          cada unidad deja más que la ganancia promedio{datos?.menu?.utilidadPromedio != null && <> ({moneda(datos.menu.utilidadPromedio)})</>}.
        </p>
      </Tarjeta>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {datos && clasificados < 2 && <Vacio>Faltan costos: registra la receta o el costo de al menos dos productos para clasificar la carta.</Vacio>}
      {datos && clasificados >= 2 && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {CLASES.map((c) => {
            const lista = productos.filter((p) => p.clase === c.clase).sort((a, b) => b.vendidos - a.vendidos);
            return (
              <section key={c.clase} aria-labelledby={`menu-${c.clase}`} className={`rounded-xl border ${c.borde} bg-gray-900 p-4 space-y-3`}>
                <header>
                  <h3 id={`menu-${c.clase}`} className={`text-lg font-semibold ${c.texto}`}><span aria-hidden>{c.emoji}</span> {c.titulo} <span className="text-sm text-gray-500">({lista.length})</span></h3>
                  <p className="text-sm text-gray-400">{c.resumen}</p>
                  {lista[0]?.accion && <p className="mt-1 text-sm text-gray-200">👉 {lista[0].accion}</p>}
                </header>
                {lista.length === 0 ? <p className="text-sm text-gray-500">Ningún plato en este grupo.</p> : (
                  <ul className="divide-y divide-gray-800">
                    {lista.slice(0, 12).map((p) => (
                      <li key={p.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span className="min-w-0 truncate text-gray-200">{p.nombre}</span>
                        <span className="shrink-0 tabular-nums text-gray-400">{p.vendidos.toLocaleString('es-CO')} vend. · {moneda(p.utilidadUnidad)} c/u</span>
                      </li>
                    ))}
                    {lista.length > 12 && <li className="py-2 text-xs text-gray-500">y {lista.length - 12} más</li>}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
      {datos && sinCosto > 0 && <Aviso tipo="alerta">{sinCosto} producto{sinCosto === 1 ? '' : 's'} sin costo completo no entra{sinCosto === 1 ? '' : 'n'} en la clasificación. Complétalos en la pestaña «Costo por plato».</Aviso>}
    </div>
  );
}
