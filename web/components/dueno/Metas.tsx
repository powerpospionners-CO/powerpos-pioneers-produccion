'use client';
import { useCallback, useEffect, useState } from 'react';
import { Flag, Store, Target, Users } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { Aviso, Indicador, Tarjeta, Vacio, ui } from '@/components/ui/Panel';

type Avance = { meta: number | null; avance: number | null; proyeccion: number; faltaPorDia: number | null; estado: 'SIN_META' | 'CUMPLIDA' | 'EN_CAMINO' | 'CERCA' | 'EN_RIESGO' };
type Sede = Avance & { sucursalId: number; nombre: string; ok: boolean; vendido: number };
type Persona = Avance & { clave: string; nombre: string; rol: string; sedes: string[]; vendido: number; ventas: number };
type Datos = { mes: string; diasMes: number; diasTranscurridos: number; puedeEditar: boolean; sedes: Sede[]; personas: Persona[]; sedesSinDatos: string[] };

const ESTADO: Record<Avance['estado'], { texto: string; color: string; barra: string }> = {
  SIN_META: { texto: 'Sin meta', color: 'text-gray-500', barra: 'bg-gray-600' },
  CUMPLIDA: { texto: 'Cumplida', color: 'text-green-400', barra: 'bg-green-500' },
  EN_CAMINO: { texto: 'En camino', color: 'text-green-400', barra: 'bg-green-500' },
  CERCA: { texto: 'Cerca', color: 'text-yellow-400', barra: 'bg-yellow-500' },
  EN_RIESGO: { texto: 'En riesgo', color: 'text-red-400', barra: 'bg-red-500' },
};
const mesActual = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date()).slice(0, 7);
const nombreMes = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const numero = (v: string) => Number(v.replace(/\D/g, '')) || 0;

function Fila({ nombre, detalle, fila, editando, valor, onValor }: { nombre: string; detalle?: string; fila: Avance & { vendido: number }; editando: boolean; valor: number; onValor: (n: number) => void }) {
  const e = ESTADO[fila.estado];
  const ancho = fila.meta ? Math.min(100, (fila.vendido / fila.meta) * 100) : 0;
  const proyectado = fila.meta ? Math.min(100, (fila.proyeccion / fila.meta) * 100) : 0;
  return (
    <li className="grid gap-3 border-t border-gray-800 px-4 py-3 first:border-t-0 sm:grid-cols-[14rem_1fr_12rem] sm:items-center">
      <div className="min-w-0">
        <p className="truncate font-medium text-white">{nombre}</p>
        {detalle && <p className="truncate text-xs text-gray-500">{detalle}</p>}
      </div>
      <div>
        <div className="relative h-3 overflow-hidden rounded-full bg-gray-800" aria-hidden>
          <div className="absolute inset-y-0 left-0 rounded-full bg-white/10" style={{ width: `${proyectado}%` }} />
          <div className={`absolute inset-y-0 left-0 rounded-full transition-[width] duration-500 ${e.barra}`} style={{ width: `${ancho}%` }} />
        </div>
        <p className="mt-1 text-xs text-gray-400">
          <span className="tabular-nums text-white">{moneda(fila.vendido)}</span>
          {fila.meta ? <> de {moneda(fila.meta)} · <span className={e.color}>{fila.avance} % · {e.texto}</span></> : <span className="text-gray-500"> · sin meta</span>}
          {fila.proyeccion > 0 && <> · cierra en ~{moneda(fila.proyeccion)}</>}
          {fila.faltaPorDia ? <> · faltan {moneda(fila.faltaPorDia)} por día</> : null}
        </p>
      </div>
      <div className="sm:text-right">
        {editando ? (
          <input inputMode="numeric" aria-label={`Meta de ${nombre}`} className={`${ui.input} w-full text-right tabular-nums`} placeholder="Sin meta"
            value={valor ? valor.toLocaleString('es-CO') : ''} onChange={(ev) => onValor(numero(ev.target.value))} />
        ) : <span className={`text-sm font-semibold ${e.color}`}>{fila.meta ? moneda(fila.meta) : '—'}</span>}
      </div>
    </li>
  );
}

export default function Metas() {
  const [mes, setMes] = useState(mesActual());
  const [datos, setDatos] = useState<Datos | null>(null);
  const [falla, setFalla] = useState('');
  const [editando, setEditando] = useState(false);
  const [borrador, setBorrador] = useState<{ sedes: Record<string, number>; personas: Record<string, number> }>({ sedes: {}, personas: {} });
  const [guardando, setGuardando] = useState(false);
  const [listo, setListo] = useState('');

  const tomar = (d: Datos) => {
    setDatos(d);
    setBorrador({
      sedes: Object.fromEntries(d.sedes.filter((s) => s.meta).map((s) => [String(s.sucursalId), s.meta!])),
      personas: Object.fromEntries(d.personas.filter((p) => p.meta).map((p) => [p.clave, p.meta!])),
    });
  };
  const cargar = useCallback(() => {
    setDatos(null); setEditando(false);
    api.get('/dueno/metas', { params: { mes } }).then(({ data }) => { tomar(data); setFalla(''); }).catch((e) => setFalla(e?.response?.data?.message || 'No se pudo consultar'));
  }, [mes]);
  useEffect(() => { cargar(); }, [cargar]);

  const guardar = async () => {
    setGuardando(true); setListo('');
    try {
      const { data } = await api.put('/dueno/metas', { mes, ...borrador });
      tomar(data); setEditando(false); setFalla(''); setListo('Metas guardadas.');
    } catch (e: any) { setFalla(e?.response?.data?.message || 'No se pudieron guardar las metas'); }
    finally { setGuardando(false); }
  };

  const conMeta = datos?.sedes.filter((s) => s.meta) || [];
  const metaTotal = conMeta.reduce((s, x) => s + (x.meta || 0), 0);
  const vendidoTotal = (datos?.sedes || []).reduce((s, x) => s + x.vendido, 0);
  const proyeccionTotal = (datos?.sedes || []).reduce((s, x) => s + x.proyeccion, 0);
  const enRiesgo = (datos?.personas || []).filter((p) => p.estado === 'EN_RIESGO').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div><label className={ui.etiqueta}>Mes</label><input type="month" className={ui.input} value={mes} onChange={(e) => e.target.value && setMes(e.target.value)} /></div>
        {datos?.puedeEditar && !editando && <button type="button" className={ui.primario} onClick={() => { setEditando(true); setListo(''); }}>Definir metas</button>}
        {editando && <>
          <button type="button" className={ui.primario} disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar metas'}</button>
          <button type="button" className={ui.secundario} disabled={guardando} onClick={() => { if (datos) tomar(datos); setEditando(false); }}>Cancelar</button>
        </>}
      </div>
      {falla && <Aviso tipo="error">{falla}</Aviso>}
      {listo && <Aviso tipo="exito">{listo}</Aviso>}
      {!!datos?.sedesSinDatos.length && <Aviso tipo="alerta">Sin datos de: {datos.sedesSinDatos.join(', ')}.</Aviso>}
      {datos && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Indicador icono={Target} etiqueta={`Vendido en ${nombreMes(datos.mes)}`} valor={moneda(vendidoTotal)} tono="naranja"
            detalle={metaTotal ? <span className="text-gray-400">{Math.round((vendidoTotal / metaTotal) * 100)} % de {moneda(metaTotal)}</span> : <span className="text-gray-500">Sin metas definidas</span>} />
          <Indicador icono={Flag} etiqueta="Cierre al ritmo actual" valor={moneda(proyeccionTotal)} tono={metaTotal && proyeccionTotal >= metaTotal ? 'verde' : metaTotal ? 'amarillo' : 'gris'}
            detalle={<span className="text-gray-400">Día {datos.diasTranscurridos} de {datos.diasMes}</span>} />
          <Indicador icono={Users} etiqueta="Personas con meta en riesgo" valor={enRiesgo} tono={enRiesgo ? 'rojo' : 'gris'} />
        </div>
      )}

      <Tarjeta sinRelleno titulo={<h2 className="flex items-center gap-2 font-semibold text-white"><Store size={16} className="text-orange-400" />Metas por sede</h2>}>
        <ul>{(datos?.sedes || []).map((s) => (
          <Fila key={s.sucursalId} nombre={s.nombre} fila={s} editando={editando} valor={borrador.sedes[String(s.sucursalId)] || 0}
            onValor={(n) => setBorrador((b) => ({ ...b, sedes: { ...b.sedes, [String(s.sucursalId)]: n } }))} />
        ))}</ul>
        {!datos && !falla && <Vacio>Cargando…</Vacio>}
      </Tarjeta>

      <Tarjeta sinRelleno titulo={<h2 className="flex items-center gap-2 font-semibold text-white"><Users size={16} className="text-orange-400" />Metas por persona</h2>}>
        <p className="border-b border-gray-800 px-4 py-3 text-xs text-gray-500">Cuenta las ventas que cada persona registró en el mes, en todas las sedes. La barra clara muestra a dónde llegaría al ritmo actual.{datos && !datos.puedeEditar ? ' Solo el administrador de la empresa puede cambiar las metas.' : ''}</p>
        <ul>{(datos?.personas || []).map((p) => (
          <Fila key={p.clave} nombre={p.nombre} detalle={`${p.rol} · ${p.sedes.join(', ')} · ${p.ventas} ventas`} fila={p} editando={editando} valor={borrador.personas[p.clave] || 0}
            onValor={(n) => setBorrador((b) => ({ ...b, personas: { ...b.personas, [p.clave]: n } }))} />
        ))}</ul>
        {datos && !datos.personas.length && <Vacio>Nadie ha registrado ventas en este mes.</Vacio>}
      </Tarjeta>
    </div>
  );
}
