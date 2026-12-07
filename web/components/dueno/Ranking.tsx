'use client';
import { useEffect, useState } from 'react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { Aviso, Tarjeta, Vacio, ui } from '@/components/ui/Panel';

type Fila = { ventas: number; vendido: number; ticket: number; variacion: number | null };
type Sede = Fila & { sucursalId: number; nombre: string };
type Persona = Fila & { clave: string; nombre: string; rol: string; sedes: string[] };
type Datos = { dias: number; sedes: Sede[]; personas: Persona[]; sedesSinDatos: string[] };

const MEDALLA = ['🥇', '🥈', '🥉'];
const ROL: Record<string, string> = { ADMIN_EMPRESA: 'Administrador', GERENTE: 'Gerente', CAJERO: 'Cajero', MESERO: 'Mesero', COCINERO: 'Cocina' };

function Cambio({ v }: { v: number | null }) {
  if (v === null) return <span className="text-gray-500">nuevo</span>;
  return <span className={v >= 0 ? 'text-green-400' : 'text-red-400'}>{v >= 0 ? '▲' : '▼'} {Math.abs(v).toLocaleString('es-CO')}%</span>;
}

function Tabla<T extends Fila>({ filas, nombre, detalle, clave }: { filas: T[]; nombre: (f: T) => string; detalle?: (f: T) => string; clave: (f: T) => string | number }) {
  const max = Math.max(1, ...filas.map((f) => f.vendido));
  return (
    <ol className="space-y-3">
      {filas.map((f, i) => (
        <li key={clave(f)} className="space-y-1">
          <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="min-w-0 truncate text-gray-100"><span className="inline-block w-8" aria-label={`Puesto ${i + 1}`}>{MEDALLA[i] || `${i + 1}.`}</span>{nombre(f)}{detalle && <span className="ml-2 text-xs text-gray-500">{detalle(f)}</span>}</span>
            <span className="tabular-nums text-gray-300">{moneda(f.vendido)} · {f.ventas} ventas · ticket {moneda(f.ticket)} · <Cambio v={f.variacion} /></span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-gray-800"><div className={`h-full rounded-full ${i === 0 ? 'bg-amber-400' : 'bg-orange-500/70'}`} style={{ width: `${(f.vendido / max) * 100}%` }} /></div>
        </li>
      ))}
    </ol>
  );
}

export default function Ranking() {
  const [dias, setDias] = useState(7);
  const [datos, setDatos] = useState<Datos | null>(null);
  const [falla, setFalla] = useState('');
  useEffect(() => {
    api.get('/dueno/ranking', { params: { dias } }).then(({ data }) => { setDatos(data); setFalla(''); }).catch((e) => setFalla(e?.response?.data?.message || 'No se pudo consultar'));
  }, [dias]);
  return (
    <div className="space-y-6">
      <div><label className={ui.etiqueta}>Periodo</label>
        <select className={ui.input} value={dias} onChange={(e) => setDias(Number(e.target.value))}><option value={7}>Últimos 7 días</option><option value={30}>Últimos 30 días</option></select>
        <p className="mt-1 text-xs text-gray-500">La flecha compara con los {dias} días anteriores.</p>
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {datos && datos.sedesSinDatos.length > 0 && <Aviso tipo="alerta">Sin datos de: {datos.sedesSinDatos.join(', ')}.</Aviso>}
      {datos && (
        <div className="grid gap-6 lg:grid-cols-2">
          {datos.sedes.length > 1 && <Tarjeta titulo="Sedes"><Tabla filas={datos.sedes} nombre={(s) => s.nombre} clave={(s) => s.sucursalId} /></Tarjeta>}
          <Tarjeta titulo="Equipo">
            {datos.personas.length === 0 ? <Vacio>Sin ventas en el periodo.</Vacio> : (
              <Tabla filas={datos.personas} nombre={(p) => p.nombre} detalle={(p) => [ROL[p.rol] || p.rol, datos.sedes.length > 1 ? p.sedes.join(', ') : ''].filter(Boolean).join(' · ')} clave={(p) => p.clave} />
            )}
          </Tarjeta>
        </div>
      )}
    </div>
  );
}
