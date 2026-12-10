'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import { useDialogo } from '@/components/DialogoConfirmar';

type Aportes = { saludEmpresa: number; pensionEmpresa: number; arl: number; caja: number; icbf: number; sena: number; saludEmpleado: number; pensionEmpleado: number };
type Fila = { empleadoId: string; nombre: string; eps: string; fondoPensiones: string; origenIbc: 'NOMINA' | 'SALARIO' | 'AJUSTE'; riesgo: number; ibcCentavos: number; exonerado: boolean; aportes: Aportes; empresaCentavos: number; empleadoCentavos: number; retenidoCentavos: number; noRetenidoCentavos: number; avisos: string[] };
type Pago = { planilla: string; operador: string; fechaPago: string; totalPlanillaCentavos: number; diferenciaCentavos?: number; empresaCentavos: number; deduccionesAbonadasCentavos: number };
type Liquidacion = { mes: string; config: { sinParafiscales: boolean; sinSaludEmpresa: boolean; salarioMinimoCentavos: number; riesgos: Record<string, number> }; filas: Fila[]; totales: Record<string, number>; totalPlanillaCentavos: number; pago: Pago | null };

const c = (centavos: number) => moneda(centavos / 100);
const campo = 'rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white focus:border-orange-500 focus:outline-none';
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
// La planilla que se paga en un mes corresponde, de ordinario, a la nómina del mes anterior.
const mesAnterior = () => { const [a, m] = hoy().slice(0, 7).split('-').map(Number); return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`; };
const nombreMes = (mes: string) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const mensaje = (e: any, d: string) => { const m = e?.response?.data?.message; return Array.isArray(m) ? m.join('. ') : m || d; };
const ORIGEN = { NOMINA: 'Nómina del mes', SALARIO: 'Salario', AJUSTE: 'Ajustado' };

export default function SeguridadSocial() {
  const { confirmar, dialogo } = useDialogo();
  const [mes, setMes] = useState(mesAnterior);
  const [liq, setLiq] = useState<Liquidacion | null>(null);
  const [ajustes, setAjustes] = useState<Record<string, string>>({});
  const [cfg, setCfg] = useState({ sinParafiscales: false, sinSaludEmpresa: false, salarioMinimo: '' });
  const [pago, setPago] = useState({ planilla: '', operador: '', fechaPago: hoy(), totalPagado: '', revisado: false });
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');

  const calcular = useCallback(async (aj: Record<string, string>) => {
    setError('');
    try {
      const { data } = await api.post('/personal/seguridad-social/calcular', { mes, ajustes: aj });
      setLiq(data);
      setPago((p) => ({ ...p, totalPagado: String(Math.round(data.totalPlanillaCentavos / 100)) }));
      setCfg({ sinParafiscales: data.config.sinParafiscales, sinSaludEmpresa: data.config.sinSaludEmpresa, salarioMinimo: data.config.salarioMinimoCentavos ? String(data.config.salarioMinimoCentavos / 100) : '' });
    } catch (e) { setError(mensaje(e, 'No se pudo calcular la planilla')); }
  }, [mes]);
  useEffect(() => { setLiq(null); setAjustes({}); setAviso(''); void calcular({}); }, [calcular]);

  const guardarConfig = async (riesgos = liq?.config.riesgos || {}) => {
    setOcupado(true); setError(''); setAviso('');
    try { await api.post('/personal/seguridad-social/config', { sinParafiscales: cfg.sinParafiscales, sinSaludEmpresa: cfg.sinSaludEmpresa, salarioMinimo: cfg.salarioMinimo || 0, riesgos }); await calcular(ajustes); setAviso('Configuración guardada.'); }
    catch (e) { setError(mensaje(e, 'No se pudo guardar la configuración')); }
    finally { setOcupado(false); }
  };

  const registrar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liq || ocupado) return;
    const diferencia = Math.round(Number(pago.totalPagado || 0) * 100) - liq.totalPlanillaCentavos;
    if (!(await confirmar(`Se registrará la planilla ${pago.planilla} de ${nombreMes(mes)} por ${c(Number(pago.totalPagado) * 100)}: se abonan las deducciones de salud y pensión de los empleados y el aporte de la empresa (${c(liq.totales.empresaCentavos + liq.totales.noRetenidoCentavos + diferencia)}) queda como gasto de nómina.${diferencia ? ` La diferencia de ${c(Math.abs(diferencia))} con lo calculado se suma al aporte de la empresa.` : ''} ¿Continuar?`, { titulo: 'Registrar planilla', aceptar: 'Registrar pago' }))) return;
    setOcupado(true); setError(''); setAviso('');
    try {
      await api.post('/personal/seguridad-social/pago', { mes, ...pago, totalPagado: Number(pago.totalPagado), ajustes });
      setAviso('Planilla registrada. El gasto aparece en Financiero y las deducciones quedaron pagadas en Administración.');
      await calcular(ajustes);
    } catch (err) { setError(mensaje(err, 'No se pudo registrar la planilla')); }
    finally { setOcupado(false); }
  };

  const aplicar = async () => {
    if (!liq || ocupado) return;
    if (!(await confirmar(`Las deducciones de salud y pensión de ${nombreMes(mes)} (${c(liq.totales.porPagarDeduccionesCentavos)}) quedarán pagadas con la planilla ${liq.pago?.planilla}. No sale dinero nuevo: el gasto de la empresa baja en ese mismo valor. ¿Continuar?`, { titulo: 'Aplicar planilla a las deducciones', aceptar: 'Aplicar' }))) return;
    setOcupado(true); setError(''); setAviso('');
    try {
      await api.post('/personal/seguridad-social/conciliar', { mes });
      setAviso('Listo: las deducciones quedaron pagadas en Administración.');
      await calcular(ajustes);
    } catch (err) { setError(mensaje(err, 'No se pudo aplicar la planilla')); }
    finally { setOcupado(false); }
  };

  const t = liq?.totales;
  const pagada = !!liq?.pago;
  return <section className="space-y-4">
    {dialogo}
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold"><ShieldCheck className="text-orange-300" /> Seguridad social (PILA)</h2>
        <p className="max-w-3xl text-sm text-gray-400">Calcula los aportes de salud, pensión, ARL, caja, ICBF y SENA de cada empleado. Paga la planilla en tu operador (Aportes en Línea, SOI, Mi Planilla…) y después regístrala aquí: el sistema abona lo descontado a los empleados y lleva a gastos la parte de la empresa.</p>
      </div>
      <label className="text-sm text-gray-300">Mes de la nómina<input type="month" aria-label="Mes de la planilla" value={mes} max={hoy().slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)} className={`${campo} ml-2 py-1`} /></label>
    </div>

    {error && <p role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200">{error}</p>}
    {aviso && <p role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200">{aviso}</p>}

    <form onSubmit={(e) => { e.preventDefault(); void guardarConfig(); }} className="flex flex-wrap items-end gap-3 rounded-xl border border-gray-800 bg-gray-900 p-4">
      <label className="text-sm text-gray-300">Salario mínimo del año
        <input aria-label="Salario mínimo mensual" inputMode="numeric" placeholder="Ej. 1423500" value={cfg.salarioMinimo} onChange={(e) => setCfg({ ...cfg, salarioMinimo: e.target.value.replace(/\D/g, '') })} className={`${campo} mt-1 block w-44`} />
      </label>
      <label className="flex max-w-xs items-start gap-2 text-sm text-gray-300"><input type="checkbox" checked={cfg.sinParafiscales} onChange={(e) => setCfg({ ...cfg, sinParafiscales: e.target.checked })} className="mt-1 h-4 w-4" />
        <span>No paga ICBF ni SENA<span className="block text-xs text-gray-500">Exoneración del art. 114-1 del Estatuto Tributario.</span></span></label>
      <label className="flex max-w-xs items-start gap-2 text-sm text-gray-300"><input type="checkbox" checked={cfg.sinSaludEmpresa} onChange={(e) => setCfg({ ...cfg, sinSaludEmpresa: e.target.checked })} className="mt-1 h-4 w-4" />
        <span>No paga la salud de la empresa (8,5 %)<span className="block text-xs text-gray-500">Solo si también está exonerada de salud. Las dos aplican a quienes ganan menos de 10 mínimos; confírmalo con tu contador.</span></span></label>
      <button type="submit" disabled={ocupado} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">Guardar</button>
    </form>

    {!liq ? <p className="text-sm text-gray-400">Calculando…</p> : !liq.filas.length ? <p className="rounded-xl border border-gray-800 p-6 text-center text-sm text-gray-400">No hay empleados activos.</p> : <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Dato titulo="Total de la planilla" valor={c(liq.totalPlanillaCentavos)} clase="text-orange-300" />
        <Dato titulo="A cargo de la empresa" valor={c(t!.empresaCentavos + t!.noRetenidoCentavos)} detalle={t!.noRetenidoCentavos ? `Incluye ${c(t!.noRetenidoCentavos)} no descontado a empleados` : undefined} />
        <Dato titulo="Descontado a los empleados" valor={c(t!.empleadoCentavos - t!.noRetenidoCentavos)} detalle="Salud y pensión 4 % + 4 %" />
        <Dato titulo="Por entidad" valor="" detalle={`Salud ${c(t!.salud)} · Pensión ${c(t!.pension)} · ARL ${c(t!.arl)} · Caja ${c(t!.caja)}${t!.icbf ? ` · ICBF ${c(t!.icbf)}` : ''}${t!.sena ? ` · SENA ${c(t!.sena)}` : ''}`} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-800">
        <table className="w-full min-w-[980px] text-sm">
          <thead className="bg-gray-900 text-left text-xs uppercase text-gray-400"><tr>
            <th className="p-2">Empleado</th><th className="p-2">IBC</th><th className="p-2">Riesgo ARL</th>
            <th className="p-2 text-right">Salud<span className="block normal-case text-gray-500">empresa / empleado</span></th><th className="p-2 text-right">Pensión<span className="block normal-case text-gray-500">empresa / empleado</span></th><th className="p-2 text-right">ARL</th><th className="p-2 text-right">Caja</th><th className="p-2 text-right">ICBF + SENA</th>
            <th className="p-2 text-right">Empresa</th><th className="p-2 text-right">Trabajador</th>
          </tr></thead>
          <tbody className="divide-y divide-gray-800 tabular-nums">{liq.filas.map((f) => <tr key={f.empleadoId} className="align-top">
            <td className="p-2"><b>{f.nombre}</b><span className="block text-xs text-gray-500">{[f.eps, f.fondoPensiones].filter(Boolean).join(' · ') || 'EPS y fondo sin registrar'}</span>
              {f.avisos.map((a) => <span key={a} className="mt-1 block text-xs text-amber-300">{a}</span>)}</td>
            <td className="p-2"><input aria-label={`IBC de ${f.nombre}`} inputMode="numeric" disabled={pagada} value={ajustes[f.empleadoId] ?? String(Math.round(f.ibcCentavos / 100))}
              onChange={(e) => setAjustes({ ...ajustes, [f.empleadoId]: e.target.value.replace(/\D/g, '') })}
              onBlur={() => void calcular(ajustes)} className={`${campo} w-32 py-1 text-right`} />
              <span className="block text-xs text-gray-500">{ORIGEN[f.origenIbc]}</span></td>
            <td className="p-2"><select aria-label={`Riesgo ARL de ${f.nombre}`} disabled={pagada || ocupado} value={f.riesgo} onChange={(e) => void guardarConfig({ ...liq.config.riesgos, [f.empleadoId]: Number(e.target.value) })} className={`${campo} py-1`}>
              {[1, 2, 3, 4, 5].map((r) => <option key={r} value={r}>{['I', 'II', 'III', 'IV', 'V'][r - 1]}</option>)}
            </select></td>
            <td className="p-2 text-right"><Partes empresa={f.aportes.saludEmpresa} empleado={f.aportes.saludEmpleado} /></td>
            <td className="p-2 text-right"><Partes empresa={f.aportes.pensionEmpresa} empleado={f.aportes.pensionEmpleado} /></td>
            <td className="p-2 text-right">{c(f.aportes.arl)}</td>
            <td className="p-2 text-right">{c(f.aportes.caja)}</td>
            <td className="p-2 text-right">{f.exonerado ? <span className="text-xs text-emerald-300">Exonerado</span> : c(f.aportes.icbf + f.aportes.sena)}</td>
            <td className="p-2 text-right font-semibold">{c(f.empresaCentavos + f.noRetenidoCentavos)}</td>
            <td className="p-2 text-right">{c(f.empleadoCentavos - f.noRetenidoCentavos)}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">Cada aporte se aproxima al múltiplo de $100 superior, como en la PILA. El IBC sale de la nómina del mes (la base que usó el asistente de salud y pensión); si alguien entró, salió o tuvo una incapacidad, ajústalo antes de registrar. Compara el total con el que te da el operador antes de pagar.</p>

      {liq.pago && <div className="flex items-start gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 text-sm text-emerald-100">
        <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-300" />
        <p>Planilla <b>{liq.pago.planilla}</b>{liq.pago.operador ? ` (${liq.pago.operador})` : ''} registrada como pagada el {liq.pago.fechaPago} por {c(liq.pago.totalPlanillaCentavos)}{liq.pago.diferenciaCentavos ? ` (diferencia con lo calculado: ${c(liq.pago.diferenciaCentavos)})` : ''}. Aporte de la empresa: {c(liq.pago.empresaCentavos)}; deducciones abonadas: {c(liq.pago.deduccionesAbonadasCentavos)}.</p>
      </div>}
      {liq.pago && t!.porPagarDeduccionesCentavos > 0 && <div role="alert" className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-100">
        <p>Hay {c(t!.porPagarDeduccionesCentavos)} de deducciones de salud y pensión de este mes que siguen pendientes en Administración. Pasa cuando la nómina se registra o se corrige después de la planilla: esa parte quedó como gasto de la empresa.</p>
        <button type="button" disabled={ocupado} onClick={() => void aplicar()} className="rounded-lg bg-orange-500 px-4 py-2 font-bold text-white disabled:opacity-40">Aplicar la planilla a las deducciones</button>
      </div>}
      {!liq.pago && <form onSubmit={registrar} className="space-y-3 rounded-xl border border-gray-800 bg-gray-900 p-4">
        <h3 className="font-semibold">Registrar el pago de la planilla</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm text-gray-300">Número de planilla<input required maxLength={40} value={pago.planilla} onChange={(e) => setPago({ ...pago, planilla: e.target.value })} className={`${campo} mt-1 w-full`} /></label>
          <label className="text-sm text-gray-300">Operador (opcional)<input maxLength={80} placeholder="Aportes en Línea, SOI…" value={pago.operador} onChange={(e) => setPago({ ...pago, operador: e.target.value })} className={`${campo} mt-1 w-full`} /></label>
          <label className="text-sm text-gray-300">Fecha de pago<input type="date" required max={hoy()} value={pago.fechaPago} onChange={(e) => setPago({ ...pago, fechaPago: e.target.value })} className={`${campo} mt-1 w-full`} /></label>
          <label className="text-sm text-gray-300">Total pagado en el operador<input required inputMode="numeric" value={pago.totalPagado} onChange={(e) => setPago({ ...pago, totalPagado: e.target.value.replace(/\D/g, '') })} className={`${campo} mt-1 w-full text-right`} />
            {Number(pago.totalPagado) > 0 && Math.round(Number(pago.totalPagado) * 100) !== liq.totalPlanillaCentavos && <span className="mt-1 block text-xs text-amber-300">Difiere de lo calculado en {c(Math.abs(Math.round(Number(pago.totalPagado) * 100) - liq.totalPlanillaCentavos))}. Revisa el IBC, la clase de riesgo o las exoneraciones; si es mora u otra novedad, se suma al aporte de la empresa.</span>}</label>
        </div>
        <label className="flex items-start gap-2 text-sm text-gray-300"><input type="checkbox" checked={pago.revisado} onChange={(e) => setPago({ ...pago, revisado: e.target.checked })} className="mt-1 h-4 w-4" /> Ya pagué esta planilla en el operador por el total indicado.</label>
        <button type="submit" disabled={ocupado || !pago.revisado || !pago.planilla.trim() || !(Number(pago.totalPagado) > 0)} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-bold text-white disabled:opacity-40">{ocupado ? 'Registrando…' : 'Registrar pago'}</button>
      </form>}
    </>}
  </section>;
}

// Salud y pensión tienen dos partes: la empresa (8,5 % y 12 %) y el empleado (4 % y 4 %, se le descuenta).
function Partes({ empresa, empleado }: { empresa: number; empleado: number }) {
  return <><span className="block">{empresa ? c(empresa) : <span className="text-xs text-emerald-300">Exonerada</span>} <span className="text-gray-500">/</span> {c(empleado)}</span>
    <span className="block text-xs text-gray-500">Total {c(empresa + empleado)}</span></>;
}

function Dato({ titulo, valor, detalle, clase = '' }: { titulo: string; valor: string; detalle?: string; clase?: string }) {
  return <div className="rounded-xl border border-gray-800 bg-gray-900 p-3"><p className="text-xs text-gray-400">{titulo}</p>{valor && <p className={`text-xl font-bold tabular-nums ${clase}`}>{valor}</p>}{detalle && <p className="mt-1 text-xs text-gray-400">{detalle}</p>}</div>;
}
