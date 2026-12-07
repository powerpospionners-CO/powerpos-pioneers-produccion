'use client';
import { useCallback, useEffect, useState } from 'react';
import { AlarmClock, ChefHat, Timer } from 'lucide-react';
import api from '@/lib/api';
import { Aviso, Indicador, Tarjeta, Vacio, ui } from '@/components/ui/Panel';

type Grupo = { nombre: string; cantidad: number; promedio: number; atrasados: number };
type Hora = { hora: number; cantidad: number; promedio: number; atrasados: number };
type Datos = {
  dias: number; total: number; limiteMin: number; promedio: number | null; mediana: number | null; atrasados: number; porcentajeAtrasados: number;
  porHora: Hora[]; porCocinero: Grupo[]; platosLentos: Grupo[];
  sedes: ({ sucursalId: number; nombre: string; ok: true; total: number; promedio: number | null; porcentajeAtrasados: number } | { sucursalId: number; nombre: string; ok: false })[];
};
const min = (n: number | null) => (n === null ? '—' : `${n.toLocaleString('es-CO')} min`);
const hora = (h: number) => `${h % 12 || 12} ${h < 12 ? 'a. m.' : 'p. m.'}`;

export default function TiemposCocina() {
  const [dias, setDias] = useState(7);
  const [limite, setLimite] = useState(15);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [falla, setFalla] = useState('');
  const consultar = useCallback(() => {
    api.get('/dueno/tiempos-cocina', { params: { dias, limite } }).then(({ data }) => { setDatos(data); setFalla(''); }).catch((e) => setFalla(e?.response?.data?.message || 'No se pudo consultar'));
  }, [dias, limite]);
  useEffect(() => { consultar(); }, [consultar]);
  const pico = datos?.porHora.length ? Math.max(...datos.porHora.map((h) => h.promedio)) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div><label className={ui.etiqueta}>Periodo</label>
          <select className={ui.input} value={dias} onChange={(e) => setDias(Number(e.target.value))}><option value={1}>Últimas 24 horas</option><option value={7}>7 días</option><option value={30}>30 días</option></select>
        </div>
        <div><label className={ui.etiqueta}>Se considera atrasado después de</label>
          <select className={ui.input} value={limite} onChange={(e) => setLimite(Number(e.target.value))}>{[10, 15, 20, 25, 30, 45].map((m) => <option key={m} value={m}>{m} minutos</option>)}</select>
        </div>
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {datos && datos.total === 0 && <Vacio>Aún no hay pedidos medidos. Los tiempos se registran desde hoy cada vez que la cocina marca un pedido como «Listo».</Vacio>}
      {datos && datos.total > 0 && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Indicador icono={Timer} etiqueta="Tiempo promedio hasta listo" valor={min(datos.promedio)} detalle={`Mediana ${min(datos.mediana)} · ${datos.total} pedidos`} />
            <Indicador icono={AlarmClock} etiqueta={`Atrasados (más de ${datos.limiteMin} min)`} valor={`${datos.porcentajeAtrasados}%`} detalle={`${datos.atrasados} pedidos`} tono={datos.porcentajeAtrasados > 20 ? 'rojo' : datos.porcentajeAtrasados > 10 ? 'amarillo' : 'verde'} />
            <Indicador icono={ChefHat} etiqueta="Hora más lenta" valor={datos.porHora.length ? hora(datos.porHora.reduce((a, b) => (b.promedio > a.promedio ? b : a)).hora) : '—'} detalle={min(pico)} tono="naranja" />
          </div>
          <Tarjeta titulo="Tiempo promedio por hora del día">
            <ul className="space-y-2">
              {datos.porHora.map((h) => (
                <li key={h.hora} className="flex items-center gap-3 text-sm">
                  <span className="w-16 text-gray-400">{hora(h.hora)}</span>
                  <span className="h-3 flex-1 overflow-hidden rounded-full bg-gray-800">
                    <span className={`block h-full rounded-full ${h.promedio > datos.limiteMin ? 'bg-red-500' : h.promedio > datos.limiteMin * 0.7 ? 'bg-yellow-500' : 'bg-green-500'}`} style={{ width: `${pico ? (h.promedio / pico) * 100 : 0}%` }} />
                  </span>
                  <span className="w-36 text-right tabular-nums text-gray-300">{min(h.promedio)} · {h.cantidad} ped.</span>
                </li>
              ))}
            </ul>
          </Tarjeta>
          <div className="grid gap-6 lg:grid-cols-2">
            <Tarjeta titulo="Platos más lentos">
              {datos.platosLentos.length === 0 ? <p className="text-sm text-gray-400">Se muestran cuando un plato tiene al menos 3 pedidos medidos.</p> : (
                <ul className="divide-y divide-gray-800">
                  {datos.platosLentos.map((p) => (
                    <li key={p.nombre} className="flex justify-between gap-3 py-2 text-sm"><span className="truncate text-gray-200">{p.nombre}</span><span className="shrink-0 tabular-nums text-gray-400">{min(p.promedio)} · {p.cantidad} ped.</span></li>
                  ))}
                </ul>
              )}
            </Tarjeta>
            <Tarjeta titulo="Por quién marcó «Listo»">
              <ul className="divide-y divide-gray-800">
                {datos.porCocinero.map((c) => (
                  <li key={c.nombre} className="flex justify-between gap-3 py-2 text-sm"><span className="truncate text-gray-200">{c.nombre}</span><span className="shrink-0 tabular-nums text-gray-400">{min(c.promedio)} · {c.cantidad} ped. · {c.atrasados} atrasados</span></li>
                ))}
              </ul>
            </Tarjeta>
          </div>
          {datos.sedes.length > 1 && (
            <Tarjeta titulo="Por sede">
              <ul className="divide-y divide-gray-800">
                {datos.sedes.map((s) => (
                  <li key={s.sucursalId} className="flex justify-between gap-3 py-2 text-sm"><span className="text-gray-200">{s.nombre}</span>
                    <span className="tabular-nums text-gray-400">{s.ok ? `${min(s.promedio)} · ${s.total} ped. · ${s.porcentajeAtrasados}% atrasados` : 'Sin conexión'}</span></li>
                ))}
              </ul>
            </Tarjeta>
          )}
        </>
      )}
    </div>
  );
}
