'use client';
import { useCallback, useEffect, useState } from 'react';
import { CalendarDays, PartyPopper, TrendingUp } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { exportarCsv } from '@/lib/csv';
import { Aviso, Indicador, Tarjeta, Vacio, ui } from '@/components/ui/Panel';

type Dia = { fecha: string; diaSemana: number; festivo: string | null; esperado: number; minimo: number; maximo: number; semanaPasada: number | null; productos: { producto: string; cantidad: number }[] };
type Datos = { hoy: string; dias: Dia[]; sinHistoria: boolean; sedes: { sucursalId: number; nombre: string; ok: boolean; festivos?: { factor: number; festivos: number } | null; dias?: Dia[] }[] };

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const fechaCorta = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const especial = (d: Dia) => !!d.festivo || d.diaSemana === 0 || d.diaSemana === 6;

export default function Pronostico() {
  const [dias, setDias] = useState(14);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [falla, setFalla] = useState('');
  const [abierto, setAbierto] = useState<string | null>(null);
  const cargar = useCallback(() => {
    setDatos(null);
    api.get('/dueno/pronostico', { params: { dias } })
      .then(({ data }) => { setDatos(data); setFalla(''); })
      .catch((e) => setFalla(e?.response?.data?.message || 'No se pudo consultar'));
  }, [dias]);
  useEffect(() => { cargar(); }, [cargar]);

  const lista = datos?.dias || [];
  const max = Math.max(1, ...lista.map((d) => d.maximo));
  const total = lista.reduce((s, d) => s + d.esperado, 0);
  const mejor = lista.reduce<Dia | null>((m, d) => (!m || d.esperado > m.esperado ? d : m), null);
  const festivos = lista.filter((d) => d.festivo);
  const sedesFestivo = (datos?.sedes || []).filter((s) => s.ok && s.festivos);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className={ui.etiqueta}>Próximos</label>
          <select className={ui.input} value={dias} onChange={(e) => setDias(Number(e.target.value))}>
            {[7, 14, 21, 31].map((d) => <option key={d} value={d}>{d} días</option>)}
          </select>
        </div>
        {lista.length > 0 && <button type="button" className={ui.secundario} onClick={() => exportarCsv(`pronostico-${datos!.hoy}.csv`, ['Fecha', 'Día', 'Festivo', 'Esperado', 'Mínimo', 'Máximo', 'Mismo día semana pasada', 'Productos'], lista.map((d) => [d.fecha, DIAS[d.diaSemana], d.festivo || '', d.esperado, d.minimo, d.maximo, d.semanaPasada ?? '', d.productos.map((p) => `${p.producto}: ${p.cantidad}`).join(' | ')]))}>Exportar CSV</button>}
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {datos?.sinHistoria && <Aviso tipo="alerta">Aún no hay suficientes ventas para pronosticar. Con unas semanas de ventas registradas aparecerán las cifras.</Aviso>}
      {datos && !datos.sinHistoria && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Indicador icono={TrendingUp} etiqueta={`Ventas esperadas en ${lista.length} días`} valor={moneda(total)} tono="naranja" />
          <Indicador icono={CalendarDays} etiqueta="Día más fuerte" valor={mejor ? `${DIAS[mejor.diaSemana]} ${fechaCorta(mejor.fecha)}` : '—'} detalle={mejor ? <span className="text-gray-400">{moneda(mejor.esperado)}</span> : undefined} />
          <Indicador icono={PartyPopper} etiqueta="Festivos en el periodo" valor={festivos.length} tono={festivos.length ? 'amarillo' : 'gris'}
            detalle={festivos.length ? <span className="text-gray-400">{festivos.map((d) => `${fechaCorta(d.fecha)} (${d.festivo})`).join(', ')}</span> : undefined} />
        </div>
      )}

      <Tarjeta sinRelleno titulo="Ventas esperadas por día">
        <p className="border-b border-gray-800 px-4 py-3 text-xs text-gray-500">
          Se calcula con lo vendido el mismo día de la semana en las últimas 8 semanas (las más recientes pesan más). En los festivos se ajusta con lo que pasó en los festivos del último año.
          {sedesFestivo.length > 0 && ` En festivo vendes ${sedesFestivo.map((s) => `${Math.round(s.festivos!.factor * 100)} % de un día normal${sedesFestivo.length > 1 ? ` en ${s.nombre}` : ''}`).join(', ')}.`}
          {' '}Toca un día para ver qué productos preparar.
        </p>
        <ul>
          {lista.map((d) => {
            const vsPasada = d.semanaPasada ? Math.round(((d.esperado - d.semanaPasada) / d.semanaPasada) * 100) : null;
            return (
              <li key={d.fecha} className="border-t border-gray-800 first:border-t-0">
                <button type="button" aria-expanded={abierto === d.fecha} onClick={() => setAbierto((a) => (a === d.fecha ? null : d.fecha))}
                  className="grid w-full grid-cols-[7.5rem_1fr_auto] items-center gap-3 px-4 py-3 text-left transition hover:bg-gray-800/40 active:scale-[0.995] sm:grid-cols-[9rem_1fr_9rem]">
                  <span>
                    <span className={`block text-sm font-semibold ${especial(d) ? 'text-orange-300' : 'text-white'}`}>{DIAS[d.diaSemana]}</span>
                    <span className="block text-xs text-gray-500">{fechaCorta(d.fecha)}{d.fecha === datos?.hoy ? ' · hoy' : ''}</span>
                    {d.festivo && <span className="mt-1 inline-block rounded-full bg-yellow-500/10 px-2 py-0.5 text-[11px] text-yellow-300">{d.festivo}</span>}
                  </span>
                  <span className="relative h-6 rounded bg-gray-800/60" aria-hidden>
                    <span className="absolute inset-y-0 left-0 rounded bg-orange-500/20" style={{ width: `${(d.maximo / max) * 100}%` }} />
                    <span className={`absolute inset-y-1 left-0 rounded ${d.festivo ? 'bg-yellow-500/80' : especial(d) ? 'bg-orange-500' : 'bg-orange-500/70'}`} style={{ width: `${(d.esperado / max) * 100}%` }} />
                  </span>
                  <span className="text-right">
                    <span className="block font-semibold tabular-nums text-white">{moneda(d.esperado)}</span>
                    <span className="block text-[11px] tabular-nums text-gray-500">{moneda(d.minimo)} – {moneda(d.maximo)}</span>
                    {vsPasada !== null && <span className={`block text-[11px] ${vsPasada >= 0 ? 'text-green-400' : 'text-red-400'}`}>{vsPasada >= 0 ? '+' : ''}{vsPasada} % vs. semana pasada</span>}
                  </span>
                </button>
                {abierto === d.fecha && (
                  <div className="space-y-3 bg-gray-950/60 px-4 pb-4 pt-1">
                    {d.productos.length ? (
                      <div>
                        <p className="mb-2 text-xs text-gray-500">Productos que más se venden ese día (unidades aproximadas en todas las sedes):</p>
                        <div className="flex flex-wrap gap-2">{d.productos.map((p) => <span key={p.producto} className="rounded-lg bg-gray-800 px-3 py-1.5 text-sm text-gray-200">{p.producto} <strong className="tabular-nums text-white">{p.cantidad}</strong></span>)}</div>
                      </div>
                    ) : <p className="text-xs text-gray-500">Sin datos de productos para este día de la semana.</p>}
                    {(datos?.sedes.length || 0) > 1 && (
                      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                        {datos!.sedes.map((s) => {
                          const ds = s.dias?.find((x) => x.fecha === d.fecha);
                          return <div key={s.sucursalId} className="rounded-lg bg-gray-900 px-3 py-2"><dt className="text-gray-500">{s.nombre}</dt><dd className="font-semibold tabular-nums text-white">{s.ok && ds ? moneda(ds.esperado) : 'Sin datos'}</dd></div>;
                        })}
                      </dl>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        {!datos && !falla && <Vacio>Calculando…</Vacio>}
      </Tarjeta>
      <p className="text-xs text-gray-500">Es una estimación para planear compras y turnos. Eventos, quincenas, clima o promociones pueden cambiar las ventas.</p>
    </div>
  );
}
