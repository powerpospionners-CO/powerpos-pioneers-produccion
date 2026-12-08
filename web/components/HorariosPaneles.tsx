'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Download, KeyRound, Maximize, Plus, Printer, QrCode, RefreshCw, Trash2, UserPlus } from 'lucide-react';
import QRCode from 'qrcode';
import api from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { useDialogo } from '@/components/DialogoConfirmar';

type Persona = { id: string; nombre: string; cargo: string; origen: 'PERSONAL' | 'HORARIOS'; tienePin: boolean; valorHora?: number | null; valorHoraManual?: boolean };
type Turno = { id: string; empleadoId: string; fecha: string; inicio: string; fin: string; nota: string };
type FilaHoy = { persona: Persona; estado: 'TRABAJANDO' | 'TERMINO' | 'TARDE' | 'PENDIENTE' | 'AUSENTE'; desde?: string; turno?: { inicio: string; fin: string }; tarde?: number };
type Minutos = { total: number; diurnas: number; nocturnas: number; descanso: number; extraDiurna: number; extraNocturna: number };
type Dia = { fecha: string; programado: number; turnos: { inicio: string; fin: string }[]; marcas: { id: string; entrada: string; salida: string | null; estado: string }[]; tarde: number; ausente: boolean; sinSalida: boolean; minutos: Minutos };
type FilaReporte = { persona: Persona; dias: Dia[]; totales: Minutos; programado: number; tardanzas: number; minutosTarde: number; ausencias: number; sinSalida: number; diasTrabajados: number; semanasSobreJornada: { semana: string; minutos: number }[] };

const campo = 'rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-sm text-white focus:border-orange-500 focus:outline-none';
const hoyCo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
const sumarDias = (f: string, n: number) => new Date(Date.parse(`${f}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const lunesDe = (f: string) => sumarDias(f, -((new Date(`${f}T00:00:00Z`).getUTCDay() + 6) % 7));
const diaCorto = (f: string) => new Date(`${f}T12:00:00Z`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const horas = (m: number) => (m ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}` : '—');
const horaDe = (iso: string) => new Date(iso).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'America/Bogota' });
const ESTADOS: Record<FilaHoy['estado'], [string, string]> = {
  TRABAJANDO: ['Trabajando', 'text-emerald-300'], TERMINO: ['Terminó', 'text-gray-400'], TARDE: ['No ha llegado', 'text-amber-300'], PENDIENTE: ['Aún no empieza', 'text-sky-300'], AUSENTE: ['No vino', 'text-red-300'],
};

export function Hoy({ fallar }: { fallar: (e: any, d: string) => void }) {
  const [datos, setDatos] = useState<{ fecha: string; filas: FilaHoy[]; sinSalida: { id: string; nombre: string; entrada: string }[] } | null>(null);
  const cargar = useCallback(() => api.get('/asistencia/hoy').then((r) => setDatos(r.data)).catch((e) => fallar(e, 'No se pudo cargar el día')), [fallar]);
  useEffect(() => { void cargar(); const t = setInterval(cargar, 60000); return () => clearInterval(t); }, [cargar]);
  if (!datos) return <p className="text-sm text-gray-400">Cargando…</p>;
  const cuenta = (e: FilaHoy['estado']) => datos.filas.filter((f) => f.estado === e).length;
  return <section className="space-y-3">
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {([['TRABAJANDO', 'Trabajando ahora'], ['TARDE', 'No han llegado'], ['AUSENTE', 'No vinieron'], ['PENDIENTE', 'Entran más tarde']] as const).map(([e, t]) =>
        <div key={e} className="rounded-xl border border-gray-800 bg-gray-900 p-3"><p className="text-xs text-gray-400">{t}</p><p className={`text-2xl font-bold ${ESTADOS[e][1]}`}>{cuenta(e)}</p></div>)}
    </div>
    {datos.sinSalida.length > 0 && <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm text-amber-100">
      Entradas sin salida para corregir en «Horas trabajadas»: {datos.sinSalida.map((s) => `${s.nombre} (${new Date(s.entrada).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' })} ${horaDe(s.entrada)})`).join(', ')}
    </p>}
    {datos.filas.length === 0 ? <p className="rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400">Hoy no hay turnos programados ni nadie ha marcado. Programa los turnos en «Turnos de la semana».</p> :
      <div className="overflow-x-auto rounded-xl border border-gray-800"><table className="w-full text-sm">
        <thead className="bg-gray-900 text-left text-xs uppercase text-gray-400"><tr><th className="p-3">Persona</th><th>Turno</th><th>Estado</th><th>Detalle</th></tr></thead>
        <tbody className="divide-y divide-gray-800">{datos.filas.map((f) => <tr key={f.persona.id}>
          <td className="p-3 font-semibold">{f.persona.nombre}<span className="block text-xs font-normal text-gray-500">{f.persona.cargo}</span></td>
          <td className="tabular-nums">{f.turno ? `${f.turno.inicio} – ${f.turno.fin}` : 'Sin turno'}</td>
          <td className={`font-semibold ${ESTADOS[f.estado][1]}`}>{ESTADOS[f.estado][0]}</td>
          <td className="text-gray-300">{f.desde ? `Entró a las ${horaDe(f.desde)}` : ''}{f.tarde ? `${f.desde ? ' · ' : ''}${f.tarde} min tarde` : ''}</td>
        </tr>)}</tbody>
      </table></div>}
  </section>;
}

export function Semana({ fallar, avisar }: { fallar: (e: any, d: string) => void; avisar: (t: string) => void }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [lunes, setLunes] = useState(() => lunesDe(hoyCo()));
  const [datos, setDatos] = useState<{ personas: Persona[]; turnos: Turno[] } | null>(null);
  const [nuevo, setNuevo] = useState<{ empleadoId: string; fecha: string; inicio: string; fin: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const dias = useMemo(() => Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i)), [lunes]);
  const cargar = useCallback(() => api.get('/asistencia/turnos', { params: { desde: lunes, hasta: sumarDias(lunes, 6) } }).then((r) => setDatos(r.data)).catch((e) => fallar(e, 'No se pudieron cargar los turnos')), [lunes, fallar]);
  useEffect(() => { void cargar(); }, [cargar]);
  const guardar = async () => {
    if (!nuevo) return;
    setOcupado(true);
    try { await api.post('/asistencia/turnos', nuevo); setNuevo(null); await cargar(); } catch (e) { fallar(e, 'No se pudo guardar el turno'); } finally { setOcupado(false); }
  };
  const borrar = async (t: Turno) => {
    if (!(await confirmar(`¿Quitar el turno de ${t.inicio} a ${t.fin}?`, { aceptar: 'Quitar', peligro: true }))) return;
    try { await api.delete(`/asistencia/turnos/${t.id}`); await cargar(); } catch (e) { fallar(e, 'No se pudo quitar el turno'); }
  };
  const copiar = async () => {
    setOcupado(true);
    try { const { data } = await api.post('/asistencia/turnos/copiar', { desde: sumarDias(lunes, -7), hacia: lunes }); avisar(`Se copiaron ${data.copiados} turnos de la semana anterior${data.omitidos ? ` (${data.omitidos} ya existían o se cruzaban)` : ''}.`); await cargar(); }
    catch (e) { fallar(e, 'No se pudo copiar la semana'); } finally { setOcupado(false); }
  };
  const horasPersona = (id: string) => datos?.turnos.filter((t) => t.empleadoId === id).reduce((s, t) => { const [a, b] = [t.inicio, t.fin].map((h) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3))); return s + (b > a ? b - a : b + 1440 - a); }, 0) ?? 0;

  return <section className="space-y-3">{dialogo}
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" aria-label="Semana anterior" onClick={() => setLunes(sumarDias(lunes, -7))} className="rounded-lg bg-gray-800 p-2"><ChevronLeft size={18} /></button>
      <p className="min-w-52 text-center font-semibold">Semana del {diaCorto(lunes)} al {diaCorto(sumarDias(lunes, 6))}</p>
      <button type="button" aria-label="Semana siguiente" onClick={() => setLunes(sumarDias(lunes, 7))} className="rounded-lg bg-gray-800 p-2"><ChevronRight size={18} /></button>
      <button type="button" disabled={ocupado} onClick={() => void copiar()} className="ml-auto flex items-center gap-2 rounded-lg border border-gray-600 px-3 py-2 text-sm disabled:opacity-40"><Copy size={16} /> Copiar la semana anterior</button>
    </div>
    {!datos ? <p className="text-sm text-gray-400">Cargando…</p> : datos.personas.length === 0 ? <p className="rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400">Primero agrega a las personas en «Personas y PIN».</p> :
      <div className="overflow-x-auto rounded-xl border border-gray-800"><table className="w-full min-w-[900px] text-sm">
        <thead className="bg-gray-900 text-xs uppercase text-gray-400"><tr><th className="p-3 text-left">Persona</th>{dias.map((d) => <th key={d} className={`p-2 ${d === hoyCo() ? 'text-orange-300' : ''}`}>{diaCorto(d)}</th>)}<th className="p-2">Horas</th></tr></thead>
        <tbody className="divide-y divide-gray-800">{datos.personas.map((p) => <tr key={p.id}>
          <td className="p-3 font-semibold">{p.nombre}<span className="block text-xs font-normal text-gray-500">{p.cargo}</span></td>
          {dias.map((d) => <td key={d} className="p-1 align-top">
            <div className="space-y-1">
              {datos.turnos.filter((t) => t.empleadoId === p.id && t.fecha === d).map((t) => <button key={t.id} type="button" onClick={() => void borrar(t)} title="Quitar turno" className="group flex w-full items-center justify-between rounded-md bg-orange-500/15 px-2 py-1 text-xs tabular-nums text-orange-200 hover:bg-red-500/20 hover:text-red-200">{t.inicio}–{t.fin}<Trash2 size={12} className="opacity-0 group-hover:opacity-100" /></button>)}
              <button type="button" aria-label={`Agregar turno a ${p.nombre} el ${diaCorto(d)}`} onClick={() => setNuevo({ empleadoId: p.id, fecha: d, inicio: '08:00', fin: '16:00' })} className="flex w-full justify-center rounded-md border border-dashed border-gray-700 py-1 text-gray-500 hover:border-orange-500 hover:text-orange-300"><Plus size={14} /></button>
            </div>
          </td>)}
          <td className="p-2 text-center tabular-nums text-gray-300">{horas(horasPersona(p.id))}</td>
        </tr>)}</tbody>
      </table></div>}
    {nuevo && datos && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Nuevo turno">
      <div className="w-full max-w-sm space-y-3 rounded-2xl border border-gray-700 bg-gray-900 p-5">
        <h2 className="font-semibold">Turno de {datos.personas.find((p) => p.id === nuevo.empleadoId)?.nombre} · {diaCorto(nuevo.fecha)}</h2>
        <div className="flex items-center gap-2">
          <label className="text-sm text-gray-300">Desde<input type="time" value={nuevo.inicio} onChange={(e) => setNuevo({ ...nuevo, inicio: e.target.value })} className={`${campo} mt-1 block`} /></label>
          <label className="text-sm text-gray-300">Hasta<input type="time" value={nuevo.fin} onChange={(e) => setNuevo({ ...nuevo, fin: e.target.value })} className={`${campo} mt-1 block`} /></label>
        </div>
        <p className="text-xs text-gray-500">Si la hora de fin es menor que la de inicio, el turno termina al día siguiente.</p>
        <div className="flex gap-2">
          <button type="button" onClick={() => setNuevo(null)} className="flex-1 rounded-lg border border-gray-600 py-2 text-sm">Cancelar</button>
          <button type="button" disabled={ocupado} onClick={() => void guardar()} className="flex-1 rounded-lg bg-orange-500 py-2 text-sm font-bold disabled:opacity-40">Guardar turno</button>
        </div>
      </div>
    </div>}
  </section>;
}

export function Reporte({ fallar, avisar }: { fallar: (e: any, d: string) => void; avisar: (t: string) => void }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [rango, setRango] = useState(() => { const h = hoyCo(); return { desde: `${h.slice(0, 8)}01`, hasta: h }; });
  const [datos, setDatos] = useState<{ filas: FilaReporte[] } | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [correccion, setCorreccion] = useState<{ id?: string; empleadoId: string; nombre: string; fecha: string; entrada: string; salida: string; motivo: string } | null>(null);
  const esAdmin = useAuthStore((s) => s.usuario?.rol === 'ADMIN_EMPRESA');
  const [enviadas, setEnviadas] = useState<Record<string, boolean>>({});
  const hrs = (m: number) => Math.round((m / 60) * 100) / 100;
  // Pasa las horas extra a «Personal y pagos» como novedad; los recargos quedan en la observación.
  const enviarNomina = async (f: FilaReporte) => {
    const extra = f.totales.extraDiurna + f.totales.extraNocturna;
    const detalle = `Desde Horarios (${rango.desde} a ${rango.hasta}): extra diurnas ${hrs(f.totales.extraDiurna)} h, extra nocturnas ${hrs(f.totales.extraNocturna)} h, nocturnas ordinarias ${hrs(f.totales.nocturnas)} h, en domingo o festivo ${hrs(f.totales.descanso)} h. Trabajadas ${hrs(f.totales.total)} h de ${hrs(f.programado)} h programadas.`;
    if (!(await confirmar(`Enviar a nómina ${hrs(extra)} h extra de ${f.persona.nombre}?

${detalle}`, { titulo: 'Enviar a nómina', aceptar: 'Enviar' }))) return;
    try {
      await api.post('/personal/novedades', { empleadoId: f.persona.id, tipo: 'HORAS_EXTRA', desde: rango.desde, hasta: rango.hasta, horas: hrs(extra), observacion: detalle, revisado: true, clave: `horarios-${f.persona.id}-${rango.desde}-${rango.hasta}` });
      setEnviadas((e) => ({ ...e, [f.persona.id]: true }));
      avisar(`Novedad de horas extra de ${f.persona.nombre} registrada en Personal y pagos.`);
    } catch (e) { fallar(e, 'No se pudo enviar a nómina'); }
  };
  const cargar = useCallback(() => api.get('/asistencia/reporte', { params: rango }).then((r) => setDatos(r.data)).catch((e) => fallar(e, 'No se pudo cargar el reporte')), [rango, fallar]);
  useEffect(() => { void cargar(); }, [cargar]);

  const guardar = async (anular = false) => {
    if (!correccion) return;
    try {
      const cuerpo = { empleadoId: correccion.empleadoId, fecha: correccion.fecha, entrada: correccion.entrada, salida: correccion.salida || undefined, motivo: correccion.motivo, ...(anular ? { anular: true } : {}) };
      if (correccion.id) await api.patch(`/asistencia/marcas/${correccion.id}`, cuerpo); else await api.post('/asistencia/marcas', cuerpo);
      setCorreccion(null); avisar(anular ? 'Marca anulada.' : 'Marca guardada.'); await cargar();
    } catch (e) { fallar(e, 'No se pudo guardar la marca'); }
  };

  const exportar = () => {
    if (!datos) return;
    const filas = [['Persona', 'Cargo', 'Días trabajados', 'Horas programadas', 'Horas trabajadas', 'Diurnas', 'Nocturnas', 'Extra diurnas', 'Extra nocturnas', 'En domingo o festivo', 'Llegadas tarde', 'Minutos tarde', 'Ausencias', 'Sin salida']];
    for (const f of datos.filas) filas.push([f.persona.nombre, f.persona.cargo, String(f.diasTrabajados), horas(f.programado), horas(f.totales.total), horas(f.totales.diurnas), horas(f.totales.nocturnas), horas(f.totales.extraDiurna), horas(f.totales.extraNocturna), horas(f.totales.descanso), String(f.tardanzas), String(f.minutosTarde), String(f.ausencias), String(f.sinSalida)]);
    const csv = '﻿' + filas.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(';')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `horas-${rango.desde}-a-${rango.hasta}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return <section className="space-y-3">{dialogo}
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm text-gray-300">Desde<input type="date" value={rango.desde} onChange={(e) => setRango({ ...rango, desde: e.target.value })} className={`${campo} mt-1 block`} /></label>
      <label className="text-sm text-gray-300">Hasta<input type="date" value={rango.hasta} onChange={(e) => setRango({ ...rango, hasta: e.target.value })} className={`${campo} mt-1 block`} /></label>
      <button type="button" disabled={!datos?.filas.length} onClick={exportar} className="ml-auto flex items-center gap-2 rounded-lg border border-gray-600 px-3 py-2 text-sm disabled:opacity-40"><Download size={16} /> Descargar para Excel</button>
    </div>
    <p className="text-xs text-gray-500">Las horas extra se cuentan frente al turno programado de cada día (sin turno, sobre 8 horas). Nocturnas: de 7:00 p. m. a 6:00 a. m. Revisa siempre con tu contador antes de liquidar.</p>
    {!datos ? <p className="text-sm text-gray-400">Cargando…</p> : datos.filas.length === 0 ? <p className="rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400">No hay turnos ni marcas en estas fechas.</p> :
      <div className="overflow-x-auto rounded-xl border border-gray-800"><table className="w-full min-w-[900px] text-sm">
        <thead className="bg-gray-900 text-xs uppercase text-gray-400"><tr><th className="p-3 text-left">Persona</th><th>Días</th><th>Programadas</th><th>Trabajadas</th><th>Nocturnas</th><th>Extra</th><th>Dom./festivo</th><th>Tarde</th><th>Ausencias</th><th></th></tr></thead>
        <tbody className="divide-y divide-gray-800">{datos.filas.map((f) => <Fragment key={f.persona.id}>
          <tr className="text-center tabular-nums">
            <td className="p-3 text-left font-semibold">{f.persona.nombre}{f.semanasSobreJornada.length > 0 && <span className="block text-xs font-normal text-amber-300">Pasó de 42 h en {f.semanasSobreJornada.length} semana(s)</span>}</td>
            <td>{f.diasTrabajados}</td><td>{horas(f.programado)}</td><td className="font-semibold">{horas(f.totales.total)}</td><td>{horas(f.totales.nocturnas + f.totales.extraNocturna)}</td>
            <td className={f.totales.extraDiurna + f.totales.extraNocturna ? 'text-amber-300' : ''}>{horas(f.totales.extraDiurna + f.totales.extraNocturna)}</td>
            <td>{horas(f.totales.descanso)}</td>
            <td className={f.tardanzas ? 'text-amber-300' : ''}>{f.tardanzas ? `${f.tardanzas} (${f.minutosTarde} min)` : '—'}</td>
            <td className={f.ausencias ? 'text-red-300' : ''}>{f.ausencias || '—'}{f.sinSalida ? <span className="block text-xs text-amber-300">{f.sinSalida} sin salida</span> : null}</td>
            <td><button type="button" onClick={() => setAbierta(abierta === f.persona.id ? null : f.persona.id)} className="px-2 text-xs text-orange-300 underline">{abierta === f.persona.id ? 'Ocultar' : 'Ver días'}</button></td>
          </tr>
          {abierta === f.persona.id && <tr><td colSpan={10} className="bg-gray-950 p-3">
            <div className="mb-2 flex flex-wrap justify-end gap-2">
              {esAdmin && f.persona.origen === 'PERSONAL' && f.totales.extraDiurna + f.totales.extraNocturna > 0 && <button type="button" disabled={enviadas[f.persona.id]} onClick={() => void enviarNomina(f)} className="rounded-lg bg-orange-500 px-3 py-1 text-xs font-bold disabled:opacity-40">{enviadas[f.persona.id] ? 'Enviada a nómina' : `Enviar ${horas(f.totales.extraDiurna + f.totales.extraNocturna)} h extra a nómina`}</button>}
              {f.persona.origen === 'HORARIOS' && f.totales.extraDiurna + f.totales.extraNocturna > 0 && <span className="self-center text-xs text-gray-500">Para enviarla a nómina, crea su expediente en Personal y pagos.</span>}<button type="button" onClick={() => setCorreccion({ empleadoId: f.persona.id, nombre: f.persona.nombre, fecha: hoyCo(), entrada: '08:00', salida: '', motivo: '' })} className="flex items-center gap-1 rounded-lg border border-gray-600 px-3 py-1 text-xs"><Plus size={14} /> Agregar marca olvidada</button></div>
            <table className="w-full text-xs"><thead className="text-gray-500"><tr><th className="text-left">Día</th><th>Turno</th><th className="text-left">Marcas (toca para corregir)</th><th>Trabajadas</th><th>Extra</th><th>Novedad</th></tr></thead>
              <tbody>{f.dias.map((d) => <tr key={d.fecha} className="border-t border-gray-800 text-center tabular-nums">
                <td className="py-1 text-left">{diaCorto(d.fecha)}</td>
                <td>{d.turnos.map((t) => `${t.inicio}–${t.fin}`).join(', ') || '—'}</td>
                <td className="text-left">{d.marcas.map((m) => <button key={m.id} type="button" onClick={() => setCorreccion({ id: m.id, empleadoId: f.persona.id, nombre: f.persona.nombre, fecha: d.fecha, entrada: horaDe(m.entrada), salida: m.salida ? horaDe(m.salida) : '', motivo: '' })} className={`mr-2 rounded px-1 underline ${!m.salida ? 'text-amber-300' : ''}`}>{horaDe(m.entrada)}–{m.salida ? horaDe(m.salida) : 'sin salida'}</button>)}</td>
                <td>{horas(d.minutos.total)}</td><td>{horas(d.minutos.extraDiurna + d.minutos.extraNocturna)}</td>
                <td className="text-amber-300">{[d.ausente && 'No vino', d.tarde && `${d.tarde} min tarde`, d.sinSalida && 'Sin salida'].filter(Boolean).join(' · ')}</td>
              </tr>)}</tbody></table>
          </td></tr>}
        </Fragment>)}</tbody>
      </table></div>}
    {correccion && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label="Corregir marca">
      <div className="w-full max-w-sm space-y-3 rounded-2xl border border-gray-700 bg-gray-900 p-5">
        <h2 className="font-semibold">{correccion.id ? 'Corregir marca' : 'Agregar marca'} · {correccion.nombre}</h2>
        <label className="block text-sm text-gray-300">Día<input type="date" value={correccion.fecha} onChange={(e) => setCorreccion({ ...correccion, fecha: e.target.value })} className={`${campo} mt-1 block w-full`} /></label>
        <div className="flex gap-2">
          <label className="text-sm text-gray-300">Entrada<input type="time" value={correccion.entrada} onChange={(e) => setCorreccion({ ...correccion, entrada: e.target.value })} className={`${campo} mt-1 block`} /></label>
          <label className="text-sm text-gray-300">Salida<input type="time" value={correccion.salida} onChange={(e) => setCorreccion({ ...correccion, salida: e.target.value })} className={`${campo} mt-1 block`} /></label>
        </div>
        <label className="block text-sm text-gray-300">Motivo (obligatorio)<input value={correccion.motivo} maxLength={200} placeholder="Ej.: olvidó marcar la salida" onChange={(e) => setCorreccion({ ...correccion, motivo: e.target.value })} className={`${campo} mt-1 block w-full`} /></label>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setCorreccion(null)} className="flex-1 rounded-lg border border-gray-600 py-2 text-sm">Cancelar</button>
          {correccion.id && <button type="button" disabled={correccion.motivo.trim().length < 5} onClick={() => void guardar(true)} className="flex-1 rounded-lg border border-red-500/50 py-2 text-sm text-red-200 disabled:opacity-40">Anular</button>}
          <button type="button" disabled={correccion.motivo.trim().length < 5} onClick={() => void guardar()} className="flex-1 rounded-lg bg-orange-500 py-2 text-sm font-bold disabled:opacity-40">Guardar</button>
        </div>
      </div>
    </div>}
  </section>;
}

export function Personas({ fallar, avisar }: { fallar: (e: any, d: string) => void; avisar: (t: string) => void }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [personas, setPersonas] = useState<Persona[] | null>(null);
  const [form, setForm] = useState({ nombre: '', cargo: '' });
  const [pines, setPines] = useState<Record<string, string>>({});
  const [valores, setValores] = useState<Record<string, string>>({});
  const cargar = useCallback(() => api.get('/asistencia/personas').then((r) => setPersonas(r.data)).catch((e) => fallar(e, 'No se pudieron cargar las personas')), [fallar]);
  useEffect(() => { void cargar(); }, [cargar]);
  const agregar = async (e: React.FormEvent) => {
    e.preventDefault();
    try { await api.post('/asistencia/personas', form); setForm({ nombre: '', cargo: '' }); avisar('Persona agregada. Ahora asígnale un PIN.'); await cargar(); } catch (err) { fallar(err, 'No se pudo agregar'); }
  };
  const guardarPin = async (p: Persona) => {
    try { await api.post(`/asistencia/personas/${p.id}/pin`, { pin: pines[p.id] }); setPines({ ...pines, [p.id]: '' }); avisar(`PIN de ${p.nombre} guardado. Díselo solo a esa persona.`); await cargar(); } catch (err) { fallar(err, 'No se pudo guardar el PIN'); }
  };
  const guardarValor = async (p: Persona) => {
    const v = valores[p.id] ?? '';
    try { await api.post('/asistencia/costos', { empleadoId: p.id, valorHora: v === '' ? null : Number(v) }); const resto = { ...valores }; delete resto[p.id]; setValores(resto); avisar(v === '' ? `Valor hora de ${p.nombre} vuelve al calculado` : `Valor hora de ${p.nombre} guardado`); await cargar(); } catch (err) { fallar(err, 'No se pudo guardar el valor hora'); }
  };
  const retirar = async (p: Persona) => {
    if (!(await confirmar(`¿Retirar a ${p.nombre} de los horarios? Sus horas pasadas se conservan.`, { aceptar: 'Retirar', peligro: true }))) return;
    try { await api.post(`/asistencia/personas/${p.id}/retirar`); await cargar(); } catch (err) { fallar(err, 'No se pudo retirar'); }
  };
  return <section className="space-y-3">{dialogo}
    <form onSubmit={agregar} className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-800 bg-gray-900 p-3">
      <UserPlus size={18} className="text-gray-400" />
      <input aria-label="Nombre" placeholder="Nombre" required maxLength={80} value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className={`${campo} min-w-48 flex-1`} />
      <input aria-label="Cargo (opcional)" placeholder="Cargo (opcional)" maxLength={60} value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })} className={`${campo} w-48`} />
      <button type="submit" disabled={form.nombre.trim().length < 2} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold disabled:opacity-40">Agregar</button>
    </form>
    <p className="text-xs text-gray-500">Los empleados activos de «Personal y pagos» aparecen aquí solos. Agrega acá a quien no tenga expediente.</p>
    {!personas ? <p className="text-sm text-gray-400">Cargando…</p> : personas.length === 0 ? <p className="rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400">Aún no hay personas.</p> :
      <ul className="divide-y divide-gray-800 rounded-xl border border-gray-800">{personas.map((p) => <li key={p.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
        <span className="min-w-40 flex-1"><b>{p.nombre}</b>{p.cargo && <span className="text-gray-400"> · {p.cargo}</span>}<span className="block text-xs text-gray-500">{p.origen === 'PERSONAL' ? 'Del módulo Personal' : 'Agregada en Horarios'} · {p.tienePin ? <span className="text-emerald-300">tiene PIN</span> : <span className="text-amber-300">sin PIN</span>}</span></span>
        <KeyRound size={16} className="text-gray-500" />
        <input aria-label={`Nuevo PIN de ${p.nombre}`} placeholder={p.tienePin ? 'Cambiar PIN' : 'PIN de 4 a 6 números'} inputMode="numeric" autoComplete="off" maxLength={6} value={pines[p.id] ?? ''} onChange={(e) => setPines({ ...pines, [p.id]: e.target.value.replace(/\D/g, '') })} className={`${campo} w-44`} />
        <button type="button" disabled={(pines[p.id] ?? '').length < 4} onClick={() => void guardarPin(p)} className="rounded-lg bg-orange-500 px-3 py-2 text-xs font-bold disabled:opacity-40">Guardar PIN</button>
        <input aria-label={`Valor hora de ${p.nombre}`} title="Valor hora para calcular el costo de personal" placeholder={p.valorHora ? `$${p.valorHora.toLocaleString('es-CO')}/h${p.valorHoraManual ? '' : ' (salario)'}` : 'Valor hora'} inputMode="numeric" value={valores[p.id] ?? ''} onChange={(e) => setValores({ ...valores, [p.id]: e.target.value.replace(/[^0-9]/g, '') })} className={`${campo} w-36`} />
        <button type="button" disabled={valores[p.id] === undefined || (valores[p.id] === '' && !p.valorHoraManual)} onClick={() => void guardarValor(p)} className="rounded-lg border border-gray-600 px-3 py-2 text-xs text-gray-200 disabled:opacity-40">{valores[p.id] === '' && p.valorHoraManual ? 'Quitar valor' : 'Guardar valor'}</button>
        {p.origen === 'HORARIOS' && <button type="button" onClick={() => void retirar(p)} className="rounded-lg border border-gray-600 px-3 py-2 text-xs text-gray-300">Retirar</button>}
      </li>)}</ul>}
  </section>;
}

type DatosQr = { empresaId: number; sucursalId: number; modo: 'FIJO' | 'DINAMICO'; activo: boolean; codigo: string; cambiaEn: number | null };

// QR para que cada persona marque desde su celular, sin abrir la sesión de caja.
export function CodigoQr({ fallar, avisar }: { fallar: (e: any, d: string) => void; avisar: (t: string) => void }) {
  const { confirmar, pedirMotivo, dialogo } = useDialogo();
  const [datos, setDatos] = useState<DatosQr | null>(null);
  const [imagen, setImagen] = useState('');
  const [grande, setGrande] = useState(false);
  const cargar = useCallback(() => api.get('/asistencia/qr').then((r) => setDatos(r.data)).catch((e) => fallar(e, 'No se pudo cargar el QR')), [fallar]);
  useEffect(() => { void cargar(); }, [cargar]);
  // En modo pantalla el código cambia cada minuto: se vuelve a pedir justo cuando cambia.
  useEffect(() => {
    if (!datos?.cambiaEn) return;
    const t = setTimeout(() => void cargar(), datos.cambiaEn + 500);
    return () => clearTimeout(t);
  }, [datos, cargar]);
  const enlace = datos ? `${window.location.origin}/marcar-qr/${datos.empresaId}/${datos.sucursalId}?c=${datos.codigo}` : '';
  useEffect(() => { if (enlace) void QRCode.toDataURL(enlace, { width: 720, margin: 1 }).then(setImagen); }, [enlace]);

  const cambiar = async (cuerpo: Record<string, unknown>, texto: string) => {
    try { const { data } = await api.post('/asistencia/qr', cuerpo); setDatos(data); avisar(texto); } catch (e) { fallar(e, 'No se pudo cambiar el QR'); }
  };
  const imprimir = () => {
    const v = window.open('', '_blank', 'width=600,height=800');
    if (!v || !imagen) return;
    v.document.title = 'QR de marcación';
    const estilo = v.document.createElement('style');
    estilo.textContent = 'body{font-family:system-ui,sans-serif;text-align:center;padding:24px;color:#000}img{width:80%;max-width:480px}h1{font-size:28px;margin:8px 0}p{font-size:18px;margin:6px 0}';
    v.document.head.appendChild(estilo);
    const h = v.document.createElement('h1'); h.textContent = 'Marca tu entrada y salida';
    const p1 = v.document.createElement('p'); p1.textContent = 'Escanea este código con la cámara de tu celular y escribe tu PIN.';
    const img = v.document.createElement('img'); img.src = imagen; img.alt = 'Código QR';
    const p2 = v.document.createElement('p'); p2.textContent = 'Tu PIN es personal: no lo compartas.';
    v.document.body.append(h, p1, img, p2);
    img.onload = () => { v.focus(); v.print(); };
  };

  if (!datos) return <p className="text-sm text-gray-400">Cargando…</p>;
  return <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">{dialogo}
    <div className="space-y-3 rounded-xl border border-gray-800 bg-gray-900 p-4 text-sm text-gray-300">
      <h2 className="flex items-center gap-2 text-base font-semibold text-white"><QrCode size={18} /> Marcar desde el celular</h2>
      <p>Cada persona escanea este QR con la cámara de su celular, escribe su PIN y queda marcada. No necesita cuenta ni abrir la sesión de caja.</p>
      <label className="flex items-center gap-2"><input type="checkbox" checked={datos.activo} onChange={(e) => void cambiar({ activo: e.target.checked }, e.target.checked ? 'Marcación con QR activada.' : 'Marcación con QR desactivada.')} /> Permitir marcar con el QR</label>
      <div role="radiogroup" aria-label="Tipo de QR" className="grid gap-2 sm:grid-cols-2">
        {([['FIJO', 'Impreso', 'Lo imprimes y lo pegas en el local. Si alguien le toma foto podría marcar desde afuera: renuévalo si sospechas.'], ['DINAMICO', 'En una pantalla', 'Se muestra en una tablet o TV del local y cambia cada minuto. Una foto deja de servir: es el más seguro.']] as const).map(([m, t, d]) =>
          <button key={m} type="button" role="radio" aria-checked={datos.modo === m} onClick={() => void cambiar({ modo: m }, `QR ${t.toLowerCase()} activado.`)} className={`rounded-lg border p-3 text-left ${datos.modo === m ? 'border-orange-500 bg-orange-500/10' : 'border-gray-700'}`}>
            <b className="text-white">{t}</b><span className="mt-1 block text-xs text-gray-400">{d}</span>
          </button>)}
      </div>
      <div className="flex flex-wrap gap-2">
        {datos.modo === 'FIJO' && <button type="button" disabled={!imagen} onClick={imprimir} className="flex items-center gap-2 rounded-lg bg-orange-500 px-3 py-2 font-bold text-white disabled:opacity-40"><Printer size={16} /> Imprimir</button>}
        {datos.modo === 'DINAMICO' && <button type="button" onClick={() => setGrande(true)} className="flex items-center gap-2 rounded-lg bg-orange-500 px-3 py-2 font-bold text-white"><Maximize size={16} /> Mostrar en pantalla completa</button>}
        <button type="button" onClick={async () => { if (await confirmar('El QR actual dejará de funcionar. ¿Generar uno nuevo?')) void cambiar({ renovar: true }, 'Se generó un QR nuevo; el anterior ya no sirve.'); }} className="flex items-center gap-2 rounded-lg border border-gray-600 px-3 py-2"><RefreshCw size={16} /> Generar uno nuevo</button>
      </div>
      <p className="text-xs text-gray-500">Cada marca queda con la hora del servidor, no la del celular. Las personas necesitan PIN (pestaña «Personas y PIN»).</p>
    </div>
    <div className={`flex flex-col items-center justify-center rounded-xl bg-white p-4 ${datos.activo ? '' : 'opacity-40'}`}>
      {imagen && <img src={imagen} alt="QR de marcación" className="w-full max-w-xs" />}
      <p className="mt-2 text-center text-sm font-semibold text-gray-900">{datos.activo ? 'Escanea para marcar' : 'Marcación con QR desactivada'}</p>
    </div>
    {grande && <div role="dialog" aria-modal="true" aria-label="QR en pantalla completa" onClick={() => setGrande(false)} className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-white p-6 text-gray-900">
      <h2 className="text-3xl font-bold">Marca tu entrada y salida</h2>
      {imagen && <img src={imagen} alt="QR de marcación" className="h-[70dvh] max-h-[70vw]" />}
      <p className="text-lg">Escanéalo con tu celular y escribe tu PIN · cambia cada minuto</p>
      <p className="text-xs text-gray-500">Toca para salir</p>
    </div>}
  </section>;
}
