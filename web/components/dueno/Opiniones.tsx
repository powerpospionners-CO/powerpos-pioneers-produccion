'use client';
import { useEffect, useState } from 'react';
import { MessageSquare, Star, ThumbsDown } from 'lucide-react';
import api from '@/lib/api';
import { Aviso, Indicador, Tarjeta, Vacio } from '@/components/ui/Panel';

type Resumen = { total: number; promedio: number | null; porEstrella: number[] };
type Opinion = { id: string; creadoEn: string; estrellas: number; comentario: string; contacto: string };
type Datos = { resumen: Resumen; ultimos30: Resumen; opiniones: Opinion[] };

const fecha = (iso: string) => new Date(iso).toLocaleString('es-CO', { timeZone: 'America/Bogota', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const estrellas = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

export default function Opiniones() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [falla, setFalla] = useState('');
  const [filtro, setFiltro] = useState<'todas' | 'quejas'>('quejas');
  useEffect(() => {
    api.get('/tienda-admin/opiniones').then(({ data }) => setDatos(data)).catch((e) => setFalla(e?.response?.data?.message || 'No se pudieron cargar las opiniones'));
  }, []);
  if (falla) return <Aviso tipo="error">{falla}</Aviso>;
  if (!datos) return <p role="status" className="text-sm text-gray-400">Cargando opiniones…</p>;
  const quejas = datos.opiniones.filter((o) => o.estrellas <= 3);
  const lista = filtro === 'quejas' ? quejas : datos.opiniones;
  const r = datos.ultimos30;
  return (
    <div className="space-y-6">
      {datos.resumen.total === 0 ? (
        <Vacio>
          Todavía no hay opiniones. Actívalas en Configuración → Recibo del cliente → Código QR → «Pide calificar la visita».
          Cada recibo impreso llevará un código para que el cliente califique.
        </Vacio>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Indicador icono={Star} etiqueta="Promedio últimos 30 días" valor={r.promedio === null ? '—' : `${r.promedio.toLocaleString('es-CO')} / 5`} tono={r.promedio !== null && r.promedio >= 4 ? 'verde' : r.promedio !== null && r.promedio < 3.5 ? 'rojo' : 'amarillo'} detalle={`${r.total} calificaciones`} />
            <Indicador icono={MessageSquare} etiqueta="Calificaciones en total" valor={datos.resumen.total} detalle={`Promedio histórico ${datos.resumen.promedio?.toLocaleString('es-CO')}`} />
            <Indicador icono={ThumbsDown} etiqueta="Quejas (1 a 3 estrellas)" valor={quejas.length} tono={quejas.length ? 'amarillo' : 'gris'} />
          </div>
          <Tarjeta titulo="Distribución">
            <ul className="space-y-2">
              {[5, 4, 3, 2, 1].map((n) => {
                const c = datos.resumen.porEstrella[n - 1];
                const pct = datos.resumen.total ? Math.round((c / datos.resumen.total) * 100) : 0;
                return (
                  <li key={n} className="flex items-center gap-3 text-sm">
                    <span className="w-16 text-amber-400" aria-label={`${n} estrellas`}>{n} ★</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-gray-800"><span className="block h-full rounded-full bg-amber-400" style={{ width: `${pct}%` }} /></span>
                    <span className="w-20 text-right tabular-nums text-gray-400">{c} · {pct}%</span>
                  </li>
                );
              })}
            </ul>
          </Tarjeta>
          <Tarjeta titulo="Comentarios" acciones={
            <div className="flex gap-2 text-sm">
              {(['quejas', 'todas'] as const).map((f) => (
                <button key={f} type="button" onClick={() => setFiltro(f)} aria-pressed={filtro === f}
                  className={`rounded-lg px-3 py-1.5 ${filtro === f ? 'bg-orange-500 text-white' : 'bg-gray-800 text-gray-300 hover:bg-gray-700'}`}>
                  {f === 'quejas' ? `Quejas (${quejas.length})` : `Todas (${datos.opiniones.length})`}
                </button>
              ))}
            </div>
          }>
            {lista.length === 0 ? <p className="text-sm text-gray-400">{filtro === 'quejas' ? '¡Sin quejas! 🎉' : 'Sin comentarios.'}</p> : (
              <ul className="divide-y divide-gray-800">
                {lista.map((o) => (
                  <li key={o.id} className="space-y-1 py-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={o.estrellas <= 2 ? 'text-red-400' : o.estrellas === 3 ? 'text-yellow-400' : 'text-amber-400'} aria-label={`${o.estrellas} de 5 estrellas`}>{estrellas(o.estrellas)}</span>
                      <span className="text-xs text-gray-500">{fecha(o.creadoEn)}</span>
                    </div>
                    {o.comentario ? <p className="whitespace-pre-wrap text-sm text-gray-200">{o.comentario}</p> : <p className="text-sm italic text-gray-500">Sin comentario</p>}
                    {o.contacto && <p className="text-xs text-gray-400">Contacto: <span className="text-gray-200">{o.contacto}</span></p>}
                  </li>
                ))}
              </ul>
            )}
          </Tarjeta>
        </>
      )}
    </div>
  );
}
