'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Image from 'next/image';
import { Plus, Trash2, X, Banknote, CreditCard, ArrowLeftRight, Smartphone, Gift } from 'lucide-react';
import api from '@/lib/api';
import { moneda } from '@/lib/formato';
import MontoRecibido from './MontoRecibido';

const METODOS = [
  { value: 'EFECTIVO', label: 'Efectivo', icono: Banknote },
  { value: 'TARJETA', label: 'Tarjeta', icono: CreditCard },
  { value: 'TRANSFERENCIA', label: 'Transferencia', icono: ArrowLeftRight },
  { value: 'NEQUI', label: 'Nequi', icono: Smartphone },
  { value: 'DAVIPLATA', label: 'Daviplata', icono: Smartphone },
];
const TARJETA_REGALO = { value: 'TARJETA_REGALO', label: 'Tarjeta de regalo', icono: Gift };

function MarcaPago({ metodo, grande = false }: { metodo: string; grande?: boolean }) {
  const logo = ({ EFECTIVO: '/efectivo/billete-50000.png', TRANSFERENCIA: '/pagos/transferencia.svg', NEQUI: '/pagos/nequi.svg', DAVIPLATA: '/pagos/daviplata.png', DAVIVIENDA: '/pagos/davivienda.svg' } as Record<string, string>)[metodo];
  const Icono = [...METODOS, TARJETA_REGALO].find((m) => m.value === metodo)?.icono || ArrowLeftRight;
  return <span className={`flex shrink-0 items-center justify-center rounded-xl ${metodo === 'DAVIPLATA' || metodo === 'DAVIVIENDA' ? 'bg-[#ed1c24] p-2' : logo ? 'bg-white p-2' : 'bg-white/10 text-orange-300'} ${grande ? 'h-20 w-48' : 'h-11 w-20'}`}>
    {logo ? <Image src={logo} alt="" width={180} height={60} unoptimized className="h-full w-full object-contain" /> : <Icono size={grande ? 36 : 24} />}
  </span>;
}

export type PagoConfirmado = { metodoPago: string; pagos: { metodoPago: string; monto: number }[]; cambio: number; condicionPago?: "CREDITO"; vencimientoCredito?: string; motivo?: string; propina?: { monto: number; metodoPago: string }; tarjetaRegalo?: string };

// Propina sugerida en pesos enteros (misma regla que el API).
export const montoPropina = (base: number, porcentaje: number) => Math.max(0, Math.round((base * porcentaje) / 100));

export type BorradorCobro = { credito: boolean; abonoInicial?: boolean; vencimiento: string; mixto: boolean; metodoUnico: string; recibidoUnico: number; bancoTransferencia: string; lineas: { metodoPago: string; monto: string }[]; recibidosMixto: Record<number, number> };

type Linea = { metodoPago: string; monto: string };

export default function ModalCobro({ total, procesando, onConfirmar, onCancelar, titulo = 'Cobrar venta', textoConfirmar = 'Confirmar cobro', textoCancelar = 'Cancelar', metodoInicial = 'EFECTIVO', pagosIniciales, permitirCredito = false, opcionesImpresion, borradorInicial, onBorradorChange, responsable = 'cliente', edicionPago = false, cajaCerrada = false, propina: configPropina = null, basePropina, permitirTarjetaRegalo = false }: {
  // Acepta pago con tarjeta de regalo (solo ventas de mostrador y mesas).
  permitirTarjetaRegalo?: boolean;
  // Porcentaje sugerido de propina voluntaria; null = la empresa no usa propinas.
  propina?: { porcentaje: number } | null;
  basePropina?: number;
  edicionPago?: boolean;
  cajaCerrada?: boolean;
  responsable?: 'cliente' | 'distribuidor';
  borradorInicial?: BorradorCobro | null;
  onBorradorChange?: (borrador: BorradorCobro) => void;
  total: number;
  permitirCredito?: boolean;
  opcionesImpresion?: ReactNode;
  procesando?: boolean;
  onConfirmar: (pago: PagoConfirmado) => void;
  onCancelar: () => void;
  titulo?: string;
  textoConfirmar?: string;
  textoCancelar?: string;
  metodoInicial?: string;
  pagosIniciales?: { metodoPago: string; monto: string | number }[];
}) {
  const [credito, setCredito] = useState(permitirCredito && (borradorInicial?.credito ?? false));
  const [abonoInicial, setAbonoInicial] = useState(borradorInicial?.abonoInicial ?? false);
  const [vencimiento, setVencimiento] = useState(borradorInicial?.vencimiento ?? (''));
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const yaEraMixto = metodoInicial === 'MIXTO' && Array.isArray(pagosIniciales) && pagosIniciales.length > 1;
  const [mixto, setMixto] = useState(borradorInicial?.mixto ?? (yaEraMixto));
  const [metodoUnico, setMetodoUnico] = useState(borradorInicial?.metodoUnico ?? (metodoInicial === 'MIXTO' ? 'EFECTIVO' : metodoInicial));
  const [recibidoUnico, setRecibidoUnico] = useState(borradorInicial?.recibidoUnico ?? (0));
  const [bancoTransferencia, setBancoTransferencia] = useState(borradorInicial?.bancoTransferencia ?? ('TRANSFERENCIA'));
  const [lineas, setLineas] = useState<Linea[]>(
    borradorInicial?.lineas ?? (yaEraMixto
      ? pagosIniciales!.map((p) => ({ metodoPago: p.metodoPago, monto: String(p.monto) }))
      : [{ metodoPago: 'EFECTIVO', monto: String(total) }, { metodoPago: 'TRANSFERENCIA', monto: '0' }]),
  );
  const [recibidosMixto, setRecibidosMixto] = useState<Record<number, number>>(borradorInicial?.recibidosMixto ?? {});
  const [motivo, setMotivo] = useState('');
  // La propina es voluntaria: el cajero debe preguntar y marcar la respuesta del cliente.
  const [eleccionPropina, setEleccionPropina] = useState<'' | 'NO' | 'SUGERIDA' | 'OTRA'>('');
  const [otraPropina, setOtraPropina] = useState('');
  const [metodoPropina, setMetodoPropina] = useState('');
  const [codigoTarjeta, setCodigoTarjeta] = useState('');
  const [saldoTarjeta, setSaldoTarjeta] = useState<{ codigo: string; saldo: number; estado: string; vence: string; vencida: boolean } | null>(null);
  const [errorTarjeta, setErrorTarjeta] = useState('');
  const metodos = permitirTarjetaRegalo && !edicionPago ? [...METODOS, TARJETA_REGALO] : METODOS;

  useEffect(() => {
    onBorradorChange?.({ credito, abonoInicial, vencimiento, mixto, metodoUnico, recibidoUnico, bancoTransferencia, lineas, recibidosMixto });
  }, [credito, abonoInicial, vencimiento, mixto, metodoUnico, recibidoUnico, bancoTransferencia, lineas, recibidosMixto, onBorradorChange]);

  const usaPropina = !!configPropina && !edicionPago && !credito;
  const sugerida = configPropina ? montoPropina(basePropina ?? total, configPropina.porcentaje) : 0;
  const valorPropina = !usaPropina ? 0 : eleccionPropina === 'SUGERIDA' ? sugerida : eleccionPropina === 'OTRA' ? Math.max(0, Math.round(Number(otraPropina) || 0)) : 0;
  const medioPropina = metodoPropina || (mixto ? 'EFECTIVO' : metodoUnico);
  const propinaEfectivo = valorPropina > 0 && medioPropina === 'EFECTIVO' ? valorPropina : 0;
  const propinaValida = !usaPropina || (eleccionPropina !== '' && (eleccionPropina !== 'OTRA' || (valorPropina > 0 && valorPropina <= total)));
  const datosPropina = valorPropina > 0 ? { propina: { monto: valorPropina, metodoPago: medioPropina } } : {};
  const sumaLineas = lineas.reduce((acc, l) => acc + (Number(l.monto) || 0), 0);
  const resta = Math.round((total - sumaLineas) * 100) / 100;

  const metodosDisponibles = (indiceActual: number) => metodos.filter((m) => !lineas.some((l, i) => i !== indiceActual && l.metodoPago === m.value));

  const actualizarLinea = (indice: number, cambios: Partial<Linea>) => {
    setLineas((prev) => prev.map((l, i) => (i === indice ? { ...l, ...cambios } : l)));
  };
  const agregarLinea = () => {
    if (lineas.length >= 3) return;
    const usados = new Set(lineas.map((l) => l.metodoPago));
    const libre = metodos.find((m) => !usados.has(m.value));
    if (!libre) return;
    setLineas((prev) => [...prev, { metodoPago: libre.value, monto: String(Math.max(0, resta)) }]);
  };
  const quitarLinea = (indice: number) => setLineas((prev) => prev.filter((_, i) => i !== indice));

  const indiceEfectivoMixto = lineas.findIndex((l) => l.metodoPago === 'EFECTIVO' && Number(l.monto) > 0);
  const montoEfectivoMixto = indiceEfectivoMixto >= 0 ? Number(lineas[indiceEfectivoMixto].monto) || 0 : 0;
  const recibidoMixtoEfectivo = recibidosMixto[indiceEfectivoMixto] || 0;

  const usaTarjeta = !credito && (mixto ? lineas.some((l) => l.metodoPago === 'TARJETA_REGALO' && Number(l.monto) > 0) : metodoUnico === 'TARJETA_REGALO');
  const montoTarjeta = !usaTarjeta ? 0 : mixto ? Number(lineas.find((l) => l.metodoPago === 'TARJETA_REGALO')?.monto) || 0 : total;
  const codigoLimpio = codigoTarjeta.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const tarjetaValida = !usaTarjeta || codigoLimpio.length === 8;
  const consultarTarjeta = async () => {
    setErrorTarjeta(''); setSaldoTarjeta(null);
    try { const { data } = await api.get(`/tarjetas-regalo/${codigoLimpio}`); setSaldoTarjeta(data); }
    catch (e: any) { setErrorTarjeta(e?.response?.data?.message || 'No se encontró la tarjeta'); }
  };
  const puedeConfirmar = useMemo(() => {
    if (procesando) return false;
    if (!propinaValida || !tarjetaValida) return false;
    if (edicionPago && cajaCerrada && motivo.trim().length < 5) return false;
    if (credito) {
      if (!permitirCredito || total <= 0 || vencimiento < hoy) return false;
      if (!abonoInicial) return true;
      return sumaLineas > 0 && resta > 0 && lineas.every(l=>Number.isFinite(Number(l.monto)) && Number(l.monto)>0) && (indiceEfectivoMixto<0 || recibidoMixtoEfectivo>=montoEfectivoMixto);
    }
    if (!mixto) {
      if (metodoUnico === 'EFECTIVO') return edicionPago || recibidoUnico >= total + propinaEfectivo;
      return true;
    }
    if (Math.abs(resta) > 0.01) return false;
    if (lineas.some((l) => !Number(l.monto) || Number(l.monto) <= 0)) return false;
    if (!edicionPago && indiceEfectivoMixto >= 0 && recibidoMixtoEfectivo < montoEfectivoMixto + propinaEfectivo) return false;
    return true;
  }, [propinaValida, propinaEfectivo, credito, abonoInicial, sumaLineas, permitirCredito, vencimiento, hoy, procesando, mixto, metodoUnico, recibidoUnico, total, resta, lineas, indiceEfectivoMixto, recibidoMixtoEfectivo, montoEfectivoMixto, edicionPago, cajaCerrada, motivo, tarjetaValida]);

  const confirmar = () => {
    if (!puedeConfirmar) return;
    const datosTarjeta = usaTarjeta ? { tarjetaRegalo: codigoLimpio } : {};
    if (credito) { onConfirmar({ metodoPago: 'CREDITO', pagos: abonoInicial ? lineas.map(l=>({metodoPago:l.metodoPago,monto:Math.round(Number(l.monto)*100)/100})) : [], cambio: abonoInicial && indiceEfectivoMixto>=0 ? Math.max(0,recibidoMixtoEfectivo-montoEfectivoMixto) : 0, condicionPago: 'CREDITO', vencimientoCredito: vencimiento }); return; }
    if (!mixto) {
      const cambio = !edicionPago && metodoUnico === 'EFECTIVO' ? Math.max(0, recibidoUnico - total - propinaEfectivo) : 0;
      onConfirmar({ metodoPago: metodoUnico, pagos: [{ metodoPago: metodoUnico, monto: total }], cambio, ...datosPropina, ...datosTarjeta, ...(edicionPago ? { motivo: motivo.trim() } : {}) });
      return;
    }
    const pagos = lineas.map((l) => ({ metodoPago: l.metodoPago, monto: Math.round((Number(l.monto) || 0) * 100) / 100 }));
    const metodoPago = pagos.length > 1 ? 'MIXTO' : pagos[0].metodoPago;
    const cambio = !edicionPago && indiceEfectivoMixto >= 0 ? Math.max(0, recibidoMixtoEfectivo - montoEfectivoMixto - propinaEfectivo) : 0;
    onConfirmar({ metodoPago, pagos, cambio, ...datosPropina, ...datosTarjeta, ...(edicionPago ? { motivo: motivo.trim() } : {}) });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div role="dialog" aria-modal="true" aria-label={titulo} className="max-h-[94dvh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-gray-700 bg-gray-900 p-3 shadow-2xl sm:p-5">
        <div className="mb-4 flex items-center justify-between border-b border-gray-800 pb-4">
          <div>
            <h3 className="text-lg font-bold text-white">{titulo}</h3>
            <p className="mt-1 text-xs uppercase tracking-widest text-gray-400">{edicionPago ? 'Total de la venta' : 'Total a pagar'}</p>
            <p className="text-3xl font-bold tabular-nums text-orange-400 sm:text-4xl">{moneda(total)}</p>
          </div>
          <button type="button" aria-label="Cerrar cobro" disabled={procesando} onClick={onCancelar} className="flex h-11 w-11 items-center justify-center text-gray-500 hover:text-white"><X size={20} /></button>
        </div>

        {permitirCredito && <label className="mb-4 flex items-center gap-3 rounded-xl border border-amber-500/40 p-3 text-amber-200"><input type="checkbox" checked={credito} disabled={procesando} onChange={e=>{setCredito(e.target.checked);setAbonoInicial(e.target.checked && mixto && sumaLineas>0 && resta>0);}} /> Dejar un saldo a crédito del {responsable}</label>}
        {credito && <div className="mb-4 space-y-3 rounded-xl bg-gray-950 p-4"><label className="mb-3 block">Plazo del crédito (días)<input aria-label="Plazo del crédito en días" value={vencimiento?Math.round((Date.parse(vencimiento)-Date.parse(hoy))/86400000):''} type="number" min="0" max="3650" step="1" disabled={procesando} placeholder="Ej.: 8" className="ml-3 rounded border border-gray-700 bg-gray-900 p-2" onChange={e=>{const dias=Number(e.target.value);if(e.target.value!==''&&Number.isInteger(dias)&&dias>=0&&dias<=3650){const fecha=new Date(hoy+'T12:00:00Z');fecha.setUTCDate(fecha.getUTCDate()+dias);setVencimiento(fecha.toISOString().slice(0,10));}}}/></label><label>Fecha de vencimiento<input type="date" min={hoy} disabled={procesando} value={vencimiento} onChange={e=>setVencimiento(e.target.value)} className="ml-3 rounded border border-gray-700 bg-gray-900 p-2" /></label><label className="flex items-center gap-2"><input type="checkbox" checked={abonoInicial} disabled={procesando} onChange={e=>{setAbonoInicial(e.target.checked);if(e.target.checked)setMixto(true);}} /> El {responsable} paga una parte ahora</label><p className="text-sm text-amber-200">{abonoInicial ? `Abono de hoy: ${moneda(sumaLineas)} · Saldo a crédito: ${moneda(Math.max(0,resta))}` : `Saldo a crédito: ${moneda(total)}`}</p><p className="text-sm text-gray-400">Solo el dinero recibido entra a caja. El saldo pendiente queda en la cuenta del {responsable}.</p></div>}
        {edicionPago && <section className="mb-4 rounded-xl border border-amber-500/40 p-3 text-sm text-amber-100">
          <p>{cajaCerrada ? 'Conciliación de pago de una caja cerrada. Se recalculan el efectivo esperado y la diferencia; se conservan el conteo, el retiro y la fecha del cierre.' : 'Corrección del pago registrado. No se realiza un nuevo cobro.'}</p>
          <label className="mt-3 block">Motivo de la corrección{cajaCerrada ? ' (obligatorio, mínimo 5 caracteres)' : ' (opcional)'}
            <textarea value={motivo} onChange={e => setMotivo(e.target.value)} maxLength={250} required={cajaCerrada} disabled={procesando} className="mt-1 w-full rounded-lg border border-gray-600 bg-gray-950 p-2 text-white" />
          </label>
        </section>}
        {opcionesImpresion && <div className="mb-4">{opcionesImpresion}</div>}
        {usaPropina && (
          <section aria-label="Propina voluntaria" className="mb-4 space-y-3 rounded-xl border border-teal-600/40 bg-teal-950/20 p-3">
            <p className="text-sm font-semibold text-teal-200">Pregúntale al cliente si desea incluir la propina voluntaria</p>
            <div role="group" aria-label="Respuesta del cliente" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {([['NO', 'Sin propina'], ['SUGERIDA', `Sí, ${configPropina!.porcentaje} % (${moneda(sugerida)})`], ['OTRA', 'Otro valor']] as const).map(([v, t]) => (
                <button key={v} type="button" disabled={procesando || (v === 'SUGERIDA' && sugerida <= 0)} aria-pressed={eleccionPropina === v} onClick={() => setEleccionPropina(v)}
                  className={`min-h-12 rounded-lg border px-3 py-2 text-sm font-semibold ${eleccionPropina === v ? 'border-teal-400 bg-teal-500/15 text-teal-200' : 'border-gray-700 bg-gray-800 text-gray-200'} disabled:opacity-40`}>{t}</button>
              ))}
            </div>
            {eleccionPropina === 'OTRA' && (
              <label className="block text-sm text-gray-300">Valor de la propina
                <input aria-label="Valor de la propina" type="number" min={0} step={100} disabled={procesando} value={otraPropina} onChange={(e) => setOtraPropina(e.target.value)} className="mt-1 w-40 rounded-lg border border-gray-700 bg-gray-800 px-2 py-2 text-white" />
              </label>
            )}
            {valorPropina > 0 && (
              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-300">
                <label>Pagada con
                  <select aria-label="Medio de pago de la propina" disabled={procesando} value={medioPropina} onChange={(e) => setMetodoPropina(e.target.value)} className="ml-2 rounded-lg border border-gray-700 bg-gray-800 px-2 py-2 text-white">
                    {METODOS.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </label>
                <span className="font-semibold text-white">Total con propina: {moneda(total + valorPropina)}</span>
              </div>
            )}
          </section>
        )}
        {usaTarjeta && (
          <section aria-label="Tarjeta de regalo" className="mb-4 space-y-2 rounded-xl border border-fuchsia-500/40 bg-fuchsia-950/20 p-3">
            <p className="text-sm font-semibold text-fuchsia-200">Tarjeta de regalo · se descuentan {moneda(montoTarjeta)} del saldo</p>
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Código de la tarjeta de regalo" placeholder="XXXX-XXXX" maxLength={9} autoComplete="off" disabled={procesando} value={codigoTarjeta}
                onChange={(e) => { setCodigoTarjeta(e.target.value.toUpperCase()); setSaldoTarjeta(null); setErrorTarjeta(''); }}
                className="w-40 rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 font-mono tracking-widest text-white" />
              <button type="button" disabled={procesando || codigoLimpio.length !== 8} onClick={() => void consultarTarjeta()} className="rounded-lg border border-fuchsia-400/60 px-3 py-2 text-sm text-fuchsia-100 disabled:opacity-40">Consultar saldo</button>
              {saldoTarjeta && <span className={`text-sm ${saldoTarjeta.estado !== 'ACTIVA' || saldoTarjeta.vencida || saldoTarjeta.saldo < montoTarjeta ? 'font-semibold text-red-300' : 'text-emerald-300'}`}>
                {saldoTarjeta.vencida ? 'Tarjeta vencida' : saldoTarjeta.estado === 'SIN_ACTIVAR' ? 'Tarjeta sin activar: véndela primero en Tarjetas de regalo' : saldoTarjeta.estado !== 'ACTIVA' ? `Tarjeta ${saldoTarjeta.estado.toLowerCase()}` : `Saldo ${moneda(saldoTarjeta.saldo)}${saldoTarjeta.saldo < montoTarjeta ? ' · no alcanza: divide el pago' : ''}`}
              </span>}
              {errorTarjeta && <span className="text-sm text-red-300">{errorTarjeta}</span>}
            </div>
            <p className="text-xs text-gray-400">La tarjeta no da cambio en efectivo. Si el saldo no alcanza, usa «Dividir el pago» y completa con otro medio.</p>
          </section>
        )}
        <div hidden={credito && !abonoInicial}>
        <button
          type="button"
          disabled={procesando || credito}
          onClick={() => setMixto((v) => !v)}
          aria-pressed={mixto}
          className={`mb-4 min-h-12 w-full rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${mixto ? 'border-orange-500/50 bg-orange-500/10 text-orange-400' : 'border-gray-700 text-gray-300 hover:border-gray-600'}`}
        >
          {mixto ? '✓ Pago mixto (varios medios)' : 'Dividir el pago en varios medios'}
        </button>

        {!mixto ? (
          <div className="grid gap-4 md:grid-cols-[230px_minmax(0,1fr)]">
            <div>
              <p className="mb-2 text-sm font-semibold text-gray-300">¿Cómo va a pagar?</p>
              <div role="group" aria-label="Medio de pago" className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-1">
                {metodos.map((m) => (
                  <button key={m.value} type="button" aria-pressed={metodoUnico === m.value} disabled={procesando}
                    onClick={() => { if (metodoUnico !== m.value) { setMetodoUnico(m.value); setRecibidoUnico(0); } }}
                    className={`flex min-h-16 touch-manipulation flex-col items-center justify-center gap-2 rounded-xl border px-2 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-orange-400 md:flex-row md:justify-start ${metodoUnico === m.value ? 'border-orange-500 bg-orange-500/15 text-orange-300 ring-1 ring-orange-500/30' : 'border-gray-700 bg-gray-800 text-gray-200 hover:border-gray-500'}`}>
                    <MarcaPago metodo={m.value} />{m.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-0">
              {edicionPago ? <p className="rounded-xl border border-gray-700 p-5 text-gray-300">Se registrará el medio correcto para esta venta, sin movimiento de dinero en la caja actual.</p> : metodoUnico === 'EFECTIVO' ? (
                <MontoRecibido key="unico" inicial={recibidoUnico} objetivo={total + propinaEfectivo} onCambiar={setRecibidoUnico} />
              ) : (
                <div className="flex min-h-96 flex-col items-center justify-center rounded-2xl border border-gray-700 bg-gray-950 p-5 text-center sm:p-8">
                  <MarcaPago metodo={metodoUnico === 'TRANSFERENCIA' ? bancoTransferencia : metodoUnico} grande />
                  <p className="mt-5 text-xl font-semibold text-white">Pago con {metodoUnico === 'TRANSFERENCIA' && bancoTransferencia === 'DAVIVIENDA' ? 'Davivienda' : metodos.find((m) => m.value === metodoUnico)?.label}</p>
                  {metodoUnico === 'TRANSFERENCIA' && <div className="mt-4 w-full max-w-sm">
                    <p className="mb-2 text-sm text-gray-400">Banco de la transferencia</p>
                    <div role="group" aria-label="Banco de la transferencia" className="grid grid-cols-2 gap-2">
                      {['DAVIVIENDA', 'TRANSFERENCIA'].map((banco) => <button key={banco} type="button" disabled={procesando} aria-pressed={bancoTransferencia === banco} onClick={() => setBancoTransferencia(banco)} className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-xl border p-2 text-sm text-white ${bancoTransferencia === banco ? 'border-orange-400 bg-orange-500/10' : 'border-gray-700 bg-gray-900'}`}>
                        <MarcaPago metodo={banco} />{banco === 'DAVIVIENDA' ? 'Davivienda' : 'Otro banco'}
                      </button>)}
                    </div>
                    <p className="mt-2 text-xs text-gray-400">Se registra como transferencia en caja y reportes.</p>
                  </div>}
                  <p className="mt-4 text-sm text-gray-400">Total a cobrar</p>
                  <p className="mt-1 text-4xl font-bold tabular-nums text-orange-400">{moneda(total)}</p>
                  <p className="mt-6 max-w-sm rounded-xl bg-gray-900 p-4 text-sm text-gray-300">Verifica que hayas recibido el pago antes de confirmar el cobro.</p>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              {lineas.map((linea, indice) => (
                <div key={indice} className="flex items-center gap-2">
                  <span className="hidden sm:block"><MarcaPago metodo={linea.metodoPago} /></span>
                  <select
                    aria-label={`Medio de pago ${indice + 1}`}
                    disabled={procesando}
                    value={linea.metodoPago}
                    onChange={(e) => actualizarLinea(indice, { metodoPago: e.target.value })}
                    className="flex-1 rounded-lg border border-gray-700 bg-gray-800 px-2 py-2 text-sm text-white"
                  >
                    {metodosDisponibles(indice).map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                  <input
                    aria-label={`Monto del pago ${indice + 1}`}
                    disabled={procesando}
                    type="number"
                    min={0}
                    value={linea.monto}
                    onChange={(e) => actualizarLinea(indice, { monto: e.target.value })}
                    className="w-28 rounded-lg border border-gray-700 bg-gray-800 px-2 py-2 text-sm text-white"
                  />
                  {lineas.length > 1 && (
                    <button type="button" onClick={() => quitarLinea(indice)} className="text-gray-500 hover:text-red-400"><Trash2 size={16} /></button>
                  )}
                </div>
              ))}
              {lineas.length < 3 && (
                <button type="button" onClick={agregarLinea} className="flex items-center gap-1 text-sm text-orange-400 hover:text-orange-300">
                  <Plus size={14} /> Agregar otro medio de pago
                </button>
              )}
            </div>
            <div className={`rounded-lg px-3 py-2 text-sm font-semibold ${Math.abs(resta) > 0.01 ? 'bg-red-500/10 text-red-400' : 'bg-green-500/10 text-green-400'}`}>
              {credito && abonoInicial && resta > 0 ? `Quedará a crédito: ${moneda(resta)}` : Math.abs(resta) > 0.01 ? `Falta asignar ${moneda(resta)}` : 'Los pagos cubren el total ✓'}
            </div>
            {!credito && resta>0 && permitirCredito && <button type="button" disabled={procesando} onClick={()=>{setCredito(true);setAbonoInicial(true);}} className="w-full rounded-lg border border-amber-500/50 p-3 font-semibold text-amber-200">Dejar los {moneda(resta)} restantes a crédito</button>}
            {!credito && resta>0 && !permitirCredito && <p className="text-sm text-amber-200">Para dejar un saldo a crédito, vuelve a productos y selecciona el cliente.</p>}
            {!edicionPago && indiceEfectivoMixto >= 0 && (
              <MontoRecibido key={`mixto-${indiceEfectivoMixto}`} inicial={recibidoMixtoEfectivo} objetivo={montoEfectivoMixto + propinaEfectivo} onCambiar={(v) => setRecibidosMixto((prev) => ({ ...prev, [indiceEfectivoMixto]: v }))} />
            )}
          </div>
        )}

        </div>
        <div className="sticky -bottom-3 mt-5 flex gap-3 border-t border-gray-700 bg-gray-900 py-3 sm:-bottom-5 sm:py-4">
          <button type="button" disabled={procesando} onClick={onCancelar} className="flex-1 rounded-lg bg-gray-800 py-3 text-white hover:bg-gray-700">{textoCancelar}</button>
          <button type="button" onClick={confirmar} disabled={!puedeConfirmar} className="flex-1 rounded-lg bg-orange-500 py-3 font-bold text-white hover:bg-orange-600 disabled:opacity-40">
            {procesando ? 'Guardando…' : credito ? 'Registrar crédito' : textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  );
}
