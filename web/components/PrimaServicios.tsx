"use client";
import { FormEvent, useState } from "react";
import { iniciarGuardado, terminarCarga } from "@/lib/cargas";

type Empleado = { id: string; datos: Record<string, any> };
const control = "mt-1 w-full rounded-lg border border-gray-700 bg-gray-950 p-2 text-white";
const money = (n: number) => new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
function diasEntre(desde: string, hasta: string) {
  if (!desde || !hasta || desde > hasta) return 0;
  const [y,m,d] = desde.split("-").map(Number), [yy,mm,dd] = hasta.split("-").map(Number);
  return Math.min(180, (yy-y)*360+(mm-m)*30+Math.min(dd,30)-Math.min(d,30)+1);
}
export default function PrimaServicios({ empleados, periodos, onGuardar }: { empleados: Empleado[]; periodos: Empleado[]; onGuardar: (d: Record<string, any>, id?: string) => Promise<void> }) {
  const [form, setForm] = useState({ empleadoId: "", desde: "", hasta: "", fechaProgramada: "", salarioBase: "", auxilioTransporte: "0", otrosSalariales: "0", dias: "" });
  const [editarId, setEditarId] = useState("");
  const [revisado, setRevisado] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const cambiar = (campo: string, valor: string) => { setForm(f => ({ ...f, [campo]: valor })); setRevisado(false); };
  const base = Number(form.salarioBase)+Number(form.auxilioTransporte)+Number(form.otrosSalariales);
  const importe = Math.round(Math.round(base*100)*Number(form.dias)/360)/100;
  async function guardar(e: FormEvent) {
    e.preventDefault(); if (busy || !revisado) return;
    setBusy(true); setError(""); const carga = iniciarGuardado();
    try { await onGuardar({ ...form, revisado }, editarId || undefined); setRevisado(false); }
    catch (e: any) { setError(String(e.response?.data?.message || e.message || "No se pudo registrar la prima")); }
    finally { terminarCarga(carga); setBusy(false); }
  }
  return <details className="rounded-xl border border-orange-900 bg-gray-900 p-5">
    <summary className="cursor-pointer text-xl font-semibold">Prima de servicios · preparar liquidación</summary>
    <form onSubmit={guardar} className="mt-4 space-y-4">
      <p className="text-sm text-gray-300">Selecciona el empleado y revisa la base mensual promedio, el auxilio que corresponda y los días del semestre. Todos estos datos son editables antes de registrar. Los valores no se toman del documento de ejemplo.</p>
      <label className="block">Liquidación<select className={control} disabled={busy} value={editarId} onChange={e => {
        const p = periodos.find(p => p.id === e.target.value); setEditarId(e.target.value); setRevisado(false);
        if (p) { const d = p.datos; setForm({ empleadoId: d.empleadoId, desde: d.desde, hasta: d.hasta, fechaProgramada: d.fechaProgramada, salarioBase: (d.prima.salarioCentavos/100).toFixed(2), auxilioTransporte: (d.prima.transporteCentavos/100).toFixed(2), otrosSalariales: (d.prima.otrosCentavos/100).toFixed(2), dias: String(d.prima.dias) }); }
        else setForm({ empleadoId: "", desde: "", hasta: "", fechaProgramada: "", salarioBase: "", auxilioTransporte: "0", otrosSalariales: "0", dias: "" });
      }}><option value="">Nueva prima</option>{periodos.filter(p => p.datos.tipoPeriodo === "PRIMA" && p.datos.pagadoCentavos === 0).map(p => <option value={p.id} key={p.id}>{p.datos.empleado.nombre} · {p.datos.desde} a {p.datos.hasta}</option>)}</select></label>
      <fieldset disabled={busy} className="grid gap-4 md:grid-cols-2">
        <label>Empleado<select required disabled={!!editarId} className={control} value={form.empleadoId} onChange={e => { const empleado = empleados.find(x => x.id === e.target.value); setForm(f => ({ ...f, empleadoId: e.target.value, salarioBase: empleado?.datos.salarioCentavos ? (empleado.datos.salarioCentavos/100).toFixed(2) : "", desde: "", hasta: "", dias: "" })); setRevisado(false); }}><option value="">Selecciona</option>{empleados.map(e => <option key={e.id} value={e.id}>{e.datos.nombre}</option>)}</select></label>
        <label>Fecha programada del pago<input required type="date" className={control} value={form.fechaProgramada} onChange={e => cambiar("fechaProgramada",e.target.value)} /></label>
        {([ ["desde","Desde"], ["hasta","Hasta"] ] as const).map(([campo,label]) => <label key={campo}>{label}<input required type="date" className={control} min={empleados.find(e => e.id === form.empleadoId)?.datos.ingreso} value={form[campo]} onChange={e => cambiar(campo,e.target.value)} /></label>)}
        {([ ["salarioBase","Salario mensual base / promedio (COP)"], ["auxilioTransporte","Auxilio mensual de transporte aplicable (COP)"], ["otrosSalariales","Otros factores salariales mensuales promedio (COP)"] ] as const).map(([campo,label]) => <label key={campo}>{label}<input required type="number" min={campo === "salarioBase" ? "0.01" : "0"} step="0.01" className={control} value={form[campo]} onChange={e => cambiar(campo,e.target.value)} /></label>)}
        <label>Días para prima<input required type="number" min="1" max="180" step="1" className={control} value={form.dias} onChange={e => cambiar("dias",e.target.value)} /><button type="button" className="mt-2 text-orange-300 underline" onClick={() => cambiar("dias",String(diasEntre(form.desde,form.hasta)))}>Sugerir días con calendario laboral 30/360</button></label>
      </fieldset>
      <p className="text-sm text-gray-400">No dupliques en otros factores el salario o el auxilio ya ingresados. La sugerencia de días no descuenta novedades: revísalas y ajusta los días. Usa fechas del mismo semestre y posteriores al ingreso.</p>
      <div className="rounded-lg border border-gray-700 p-4"><p>Base mensual: {money(Number.isFinite(base) ? base : 0)}</p><p className="text-lg font-semibold">Prima estimada: {money(Number.isFinite(importe) ? importe : 0)}</p><p className="text-sm text-gray-400">Base × días / 360. No agrega descuentos automáticos de salud ni pensión. Si aplican otras retenciones u órdenes, deben revisarse antes de registrar.</p></div>
      <label className="flex gap-2"><input required type="checkbox" disabled={busy} checked={revisado} onChange={e => setRevisado(e.target.checked)} />Revisé salario promedio, auxilio, novedades, días y obligaciones aplicables. Confirmo que esta liquidación está lista para registrar.</label>
      <button disabled={busy || !revisado} className="rounded-lg bg-orange-600 px-4 py-2 text-white disabled:opacity-40">{busy ? "Guardando…" : editarId ? "Guardar corrección de prima" : "Registrar prima revisada"}</button>
      <p className="text-sm text-gray-400">Crea la cuenta por pagar en Finanzas. Después selecciona Â«PrimaÂ» en Registrar pago para registrar el abono real y enviar el comprobante protegido. Registrar la liquidación no gira dinero. Puedes corregir una prima sin pagos desde el selector Liquidación. La cuenta por pagar se actualiza junto con la corrección. Los pagos emitidos conservan su evidencia original.</p>
      {error && <p role="alert" className="text-red-300">{error}</p>}
    </form>
  </details>;
}
