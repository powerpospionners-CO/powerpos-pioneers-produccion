'use client';

import { useNotificar } from '@/components/Notificaciones';
import { useEffect, useState } from 'react';
import { AlertTriangle, Ban, Boxes, CircleDollarSign, List, Pencil, Printer, Receipt, RefreshCw, X } from 'lucide-react';
import api from '@/lib/api';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import ModalCobro, { PagoConfirmado } from '@/components/ModalCobro';
import { moneda } from '@/lib/formato';
import { useAuthStore } from '@/store/authStore';
import { guardarCierreCaja, imprimirCierreGuardado } from '@/lib/cierreCaja';

type Caja = { id: number; usuarioId: number; usuario?: { nombre: string }; montoInicial: string; totalEsperado?: number; totalEfectivo?: number; recaudoEfectivoHabilitado?: boolean; baseEfectivoCaja?: number | null; tarjetasRegalo?: { efectivo: number } };
type ConfiguracionRecaudo = { habilitado: boolean; baseEfectivoCaja: number | null };
type Producto = { id: number; nombre: string; codigoBarras?: string; controlaStock: boolean; stockActual: number; stockMinimo: number };
type Venta = { id: number; numero: string; total: string; metodoPago: string; creadoEn: string; estado: string; caja?: { estado: string } | null; pagos?: { metodoPago: string; monto: string }[] };
type Cajero = { id: number; nombre: string; rol: string };
type DetalleVenta = {
  numero: string;
  detalles: {
    id: number;
    cantidad: number;
    precioUnitario: string;
    subtotal: string;
    presentacionNombre: string | null;
    varianteSabor: string | null;
    producto: { nombre: string };
    adicionales: { nombre: string; precio: string; cantidad: number; subtotal: string }[];
  }[];
};

// YYYY-MM-DD en hora local (no UTC, para que cerca de medianoche no se
// corra al día siguiente/anterior como pasaría con toISOString()).
const fechaLocalISO = (fecha: Date) => {
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export default function RetailDashboard() {
  const { aviso, confirmar } = useNotificar();
  const usuario = useAuthStore((s) => s.usuario);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [ventas, setVentas] = useState<Venta[]>([]);
  const [caja, setCaja] = useState<Caja | null>(null);
  const [cajeros, setCajeros] = useState<Cajero[]>([]);
  const [cajeroId, setCajeroId] = useState('');
  const [base, setBase] = useState('');
  const [contado, setContado] = useState('');
  const [montoRetirado, setMontoRetirado] = useState('');
  const [configuracionRecaudo, setConfiguracionRecaudo] = useState<ConfiguracionRecaudo | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState('');
  const [ventaEditar, setVentaEditar] = useState<Venta | null>(null);
  const [guardandoPago, setGuardandoPago] = useState(false);
  const [ventaDetalle, setVentaDetalle] = useState<DetalleVenta | null>(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [reimprimiendoId, setReimprimiendoId] = useState<number | null>(null);
  // "Ventas recientes" se puede consultar por cualquier día, no solo hoy.
  const [fechaSeleccionada, setFechaSeleccionada] = useState(() => fechaLocalISO(new Date()));
  const [ventasFecha, setVentasFecha] = useState<Venta[]>([]);
  const [cargandoVentasFecha, setCargandoVentasFecha] = useState(false);

  const cargar = async () => {
    const [p, v, c, u, recaudo] = await Promise.allSettled([api.get('/productos'), api.get('/pedidos'), api.get('/caja/abierta'), api.get('/usuarios'), api.get('/caja/recaudo/configuracion')]);
    if (p.status === 'fulfilled') setProductos(p.value.data);
    if (v.status === 'fulfilled') setVentas(v.value.data);
    setCaja(c.status === 'fulfilled' ? c.value.data : null);
    if (c.status === 'fulfilled' && c.value.data?.recaudoEfectivoHabilitado) {
      setMontoRetirado(String(c.value.data.totalEfectivo || 0));
    }
    if (recaudo.status === 'fulfilled') {
      setConfiguracionRecaudo(recaudo.value.data);
      if (recaudo.value.data.baseEfectivoCaja !== null) setBase(String(recaudo.value.data.baseEfectivoCaja));
    }
    if (u.status === 'fulfilled') {
      const elegibles = u.value.data.filter((x: Cajero) => ['CAJERO', 'ADMIN_EMPRESA', 'GERENTE'].includes(x.rol));
      setCajeros(elegibles);
      setCajeroId((actual) => actual || String(elegibles[0]?.id || ''));
    }
  };
  useEffect(() => { void cargar(); }, []);

  const cargarVentasFecha = async (fecha: string) => {
    setCargandoVentasFecha(true);
    try {
      const { data } = await api.get('/pedidos', { params: { fecha } });
      setVentasFecha(data);
    } catch { /* silencioso: panel informativo */ }
    finally { setCargandoVentasFecha(false); }
  };
  useEffect(() => { void cargarVentasFecha(fechaSeleccionada); }, [fechaSeleccionada]);

  const abrirCaja = async () => {
    if (configuracionRecaudo?.habilitado && configuracionRecaudo.baseEfectivoCaja === null) {
      setError('Un administrador debe configurar la base fija antes de abrir caja.');
      return;
    }
    if (!cajeroId || base === '' || Number(base) < 0) return;
    setOcupado(true); setError('');
    try { await api.post('/caja/abrir', { montoInicial: Number(base), cajeroId: Number(cajeroId) }); setBase(''); await cargar(); }
    catch (e: any) { setError(e?.response?.data?.message || 'No se pudo abrir la caja.'); }
    finally { setOcupado(false); }
  };
  const cerrarCaja = async () => {
    if (!caja || contado === '' || Number(contado) < 0) return;
    setOcupado(true); setError('');
    try {
      const cierre = await guardarCierreCaja(caja.id, {
        montoFinal: Number(contado),
        ...(caja.recaudoEfectivoHabilitado ? { montoRetirado: Number(montoRetirado) } : {}),
      });
      setContado('');
      setMontoRetirado('');
      aviso(cierre.recuperado ? 'Se verificó que la caja ya quedó cerrada. Revisa la colilla antes de reimprimir.' : 'Caja cerrada correctamente.', 'exito');
      if (cierre.impresionLocal) void imprimirCierreGuardado(caja.id, usuario?.rol).then(advertencia => { if (advertencia) aviso(advertencia, 'error'); });
      await cargar();
    }
    catch (e: any) { setError(e?.response?.data?.message || e?.message || 'No se pudo confirmar el cierre de la caja.'); }
    finally { setOcupado(false); }
  };

  const anular = async (venta: Venta) => {
    if (!(await confirmar(`Se va a anular la venta ${venta.numero} por ${moneda(Number(venta.total))}. Se devuelven las existencias y se eliminan sus movimientos financieros.`, { titulo: 'Anular venta', textoConfirmar: 'Sí, anular', peligroso: true }))) return;
    setError('');
    try { await api.patch(`/pedidos/${venta.id}/estado`, { estado: 'ANULADO' }); await cargar(); await cargarVentasFecha(fechaSeleccionada); }
    catch (e: any) { setError(e?.response?.data?.message || 'No se pudo anular la venta.'); }
  };

  const verProductos = async (venta: Venta) => {
    setCargandoDetalle(true);
    try {
      const { data } = await api.get(`/pedidos/${venta.id}`);
      setVentaDetalle(data);
    } catch {
      aviso('No se pudo cargar el detalle de esa venta.', 'error');
    } finally {
      setCargandoDetalle(false);
    }
  };

  const reimprimirTicket = async (venta: Venta) => {
    setReimprimiendoId(venta.id);
    try {
      const { data } = await api.get(`/pedidos/${venta.id}`);
      const impresion = await api.post('/impresion/ticket', data);
      aviso(
        impresion.data?.impreso ? 'Se mandó el ticket a la impresora de nuevo.' : `No se pudo imprimir: ${impresion.data?.motivo || 'revisa que el agente de impresión esté conectado'}.`,
        impresion.data?.impreso ? 'exito' : 'error',
      );
    } catch (e: any) {
      aviso(e?.response?.data?.message || 'No se pudo reimprimir el ticket.', 'error');
    } finally {
      setReimprimiendoId(null);
    }
  };

  const guardarPago = async (pago: PagoConfirmado) => {
    if (!ventaEditar) return;
    setError(''); setGuardandoPago(true);
    try { await api.patch(`/pedidos/${ventaEditar.id}/pago`, pago); setVentaEditar(null); await cargar(); await cargarVentasFecha(fechaSeleccionada); }
    catch (e: any) { setError(e?.response?.data?.message || 'No se pudo actualizar el pago.'); }
    finally { setGuardandoPago(false); }
  };

  const hoy = new Date().toDateString();
  const ventasHoy = ventas.filter((v) => v.estado !== 'ANULADO' && new Date(v.creadoEn).toDateString() === hoy);
  const totalHoy = ventasHoy.reduce((sum, venta) => sum + Number(venta.total), 0);
  const bajos = productos.filter((p) => p.controlaStock && p.stockActual <= p.stockMinimo);
  return <AuthGuard><main className="min-h-screen bg-gray-950 text-white"><Navbar /><div className="mx-auto max-w-7xl space-y-6 p-4 md:p-7">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">Operación comercial</p><h1 className="mt-1 text-3xl font-bold">Resumen de tu negocio</h1><p className="mt-1 text-sm text-gray-400">Ventas, caja y existencias en una sola vista.</p></div><button onClick={cargar} className="flex items-center gap-2 rounded-lg border border-gray-700 px-3 py-2 text-sm text-gray-300 hover:text-white"><RefreshCw size={16} /> Actualizar</button></div>
    {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-red-300">{error}</div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[
      { icon: CircleDollarSign, title: 'Ventas de hoy', value: moneda(totalHoy), detail: `${ventasHoy.length} transacciones` },
      { icon: Receipt, title: 'Ventas registradas', value: String(ventas.length), detail: 'Últimas transacciones' },
      { icon: Boxes, title: 'Productos', value: String(productos.length), detail: 'En tu catálogo' },
      { icon: AlertTriangle, title: 'Existencias bajas', value: String(bajos.length), detail: 'En o bajo el mínimo' },
    ].map(({ icon: Icon, title, value, detail }) => <div key={title} className="rounded-2xl border border-gray-800 bg-gray-900 p-5"><Icon size={21} className="text-orange-500" /><p className="mt-4 text-sm text-gray-400">{title}</p><p className="mt-1 text-2xl font-bold text-white">{value}</p><p className="mt-1 text-xs text-gray-500">{detail}</p></div>)}</div>
    <div className="grid gap-5 lg:grid-cols-2"><section className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
      <h2 className="text-lg font-bold">Caja de la sucursal</h2>
      {caja ? (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-green-400">Abierta · asignada a {caja.usuario?.nombre || 'cajero'}</p>
          <p className="text-sm text-gray-400">Base inicial: {moneda(Number(caja.montoInicial))}</p>
          {caja.recaudoEfectivoHabilitado && (
            <label className="block text-sm text-gray-400">Efectivo retirado para recaudo (ventas: {moneda(caja.totalEfectivo || 0)})
              <input type="number" min="0" max={caja.totalEfectivo || 0} step="0.01" value={montoRetirado} onChange={(e) => setMontoRetirado(e.target.value)} className="mt-2 w-full rounded-lg border border-gray-700 bg-gray-800 p-3 text-white" />
            </label>
          )}
          <label className="block text-sm text-gray-400">Dinero contado al cerrar
            <input type="number" min="0" value={contado} onChange={(e) => setContado(e.target.value)} placeholder={String(caja.recaudoEfectivoHabilitado ? Number(caja.montoInicial) + Number(caja.totalEfectivo || 0) + Number(caja.tarjetasRegalo?.efectivo || 0) - Number(montoRetirado || 0) : caja.totalEsperado || 0)} className="mt-2 w-full rounded-lg border border-gray-700 bg-gray-800 p-3 text-white" />
          </label>
          <button onClick={cerrarCaja} disabled={ocupado || contado === '' || (caja.recaudoEfectivoHabilitado && (montoRetirado === '' || Number(montoRetirado) > Number(caja.totalEfectivo || 0)))} className="rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white disabled:opacity-50">Cerrar caja</button>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <p className="text-sm text-gray-400">Abre la caja antes de registrar ventas.</p>
          <label className="block text-sm text-gray-400">Asignar a
            <select value={cajeroId} onChange={(e) => setCajeroId(e.target.value)} className="mt-2 w-full rounded-lg border border-gray-700 bg-gray-800 p-3 text-white">{cajeros.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}</select>
          </label>
          <label className="block text-sm text-gray-400">Base de efectivo
            <input type="number" min="0" value={base} readOnly={configuracionRecaudo?.habilitado && configuracionRecaudo.baseEfectivoCaja !== null} onChange={(e) => setBase(e.target.value)} className="mt-2 w-full rounded-lg border border-gray-700 bg-gray-800 p-3 text-white read-only:opacity-70" />
          </label>
          {configuracionRecaudo?.habilitado && configuracionRecaudo.baseEfectivoCaja === null && <p className="text-xs text-yellow-200">Configura la base fija desde “Recaudo semanal” antes de abrir caja.</p>}
          <button onClick={abrirCaja} disabled={ocupado || !cajeroId || base === '' || (!!configuracionRecaudo?.habilitado && configuracionRecaudo.baseEfectivoCaja === null)} className="rounded-lg bg-orange-500 px-4 py-2 font-semibold text-white disabled:opacity-50">Abrir caja</button>
        </div>
      )}
    </section>
      <section className="rounded-2xl border border-gray-800 bg-gray-900 p-5"><h2 className="text-lg font-bold">Productos por reponer</h2><div className="mt-4 max-h-72 space-y-2 overflow-y-auto">{bajos.length ? bajos.map((p) => <div key={p.id} className="flex justify-between gap-3 rounded-lg bg-gray-800 p-3 text-sm"><div><strong>{p.nombre}</strong><p className="text-xs text-gray-500">{p.codigoBarras || 'Sin código de barras'}</p></div><span className="text-yellow-400">{p.stockActual} / mín. {p.stockMinimo}</span></div>) : <p className="text-sm text-gray-400">No hay productos en el nivel mínimo.</p>}</div></section></div>
    <section className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Ventas recientes</h2>
        <div className="flex items-center gap-2">
          <input type="date" value={fechaSeleccionada} max={fechaLocalISO(new Date())} onChange={(e) => setFechaSeleccionada(e.target.value)} className="rounded-lg border border-gray-700 bg-gray-800 px-3 py-1.5 text-sm text-white" />
          {fechaSeleccionada !== fechaLocalISO(new Date()) && (
            <button type="button" onClick={() => setFechaSeleccionada(fechaLocalISO(new Date()))} className="rounded-lg border border-gray-700 px-3 py-1.5 text-xs text-gray-300 hover:text-white">Hoy</button>
          )}
        </div>
      </div>
      <div className="mt-4 max-h-[28rem] overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-gray-800 text-gray-400"><tr><th className="pb-3">Venta</th><th className="pb-3">Fecha</th><th className="pb-3">Pago</th><th className="pb-3 text-right">Total</th><th className="pb-3 text-right">Acciones</th></tr></thead>
          <tbody>{ventasFecha.map((v) => <tr key={v.id} className={`border-b border-gray-800 ${v.estado === 'ANULADO' ? 'opacity-40' : ''}`}><td className="py-3">{v.numero}</td><td>{new Date(v.creadoEn).toLocaleString('es-CO')}</td><td>{v.estado === 'ANULADO' ? 'ANULADO' : v.metodoPago}</td><td className="text-right font-semibold">{moneda(Number(v.total))}</td><td className="text-right"><span className="inline-flex gap-2"><button type="button" title="Ver productos" onClick={() => verProductos(v)} className="text-gray-500 hover:text-blue-400"><List size={15} /></button><button type="button" title="Reimprimir ticket" disabled={reimprimiendoId === v.id} onClick={() => reimprimirTicket(v)} className="text-gray-500 hover:text-green-400 disabled:opacity-40"><Printer size={15} /></button>{v.estado !== 'ANULADO' && <><button type="button" title="Editar medio de pago" onClick={() => setVentaEditar(v)} className="text-gray-500 hover:text-orange-400"><Pencil size={15} /></button><button type="button" title="Anular venta" onClick={() => anular(v)} className="text-gray-500 hover:text-red-400"><Ban size={15} /></button></>}</span></td></tr>)}</tbody>
        </table>
        {!cargandoVentasFecha && !ventasFecha.length && <p className="py-8 text-center text-gray-400">No hay ventas ese día.</p>}
        {cargandoVentasFecha && <p className="py-8 text-center text-gray-500">Cargando…</p>}
      </div>
    </section>
  </div>
  {ventaEditar && (
    <ModalCobro edicionPago cajaCerrada={ventaEditar.caja?.estado === 'CERRADA'} procesando={guardandoPago} opcionesImpresion={error ? <p role="alert" className="text-red-400">{error}</p> : undefined} total={Number(ventaEditar.total)} titulo={`Editar pago · ${ventaEditar.numero}`} textoConfirmar="Guardar pago" metodoInicial={ventaEditar.metodoPago} pagosIniciales={ventaEditar.pagos} onConfirmar={guardarPago} onCancelar={() => setVentaEditar(null)} />
  )}
  {(ventaDetalle || cargandoDetalle) && (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-gray-800 bg-gray-900 p-5">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-lg font-bold text-white">Productos de la venta {ventaDetalle?.numero || ''}</h3>
          <button type="button" onClick={() => setVentaDetalle(null)} className="text-gray-500 hover:text-white"><X size={20} /></button>
        </div>
        {cargandoDetalle && <p className="py-10 text-center text-gray-500">Cargando…</p>}
        {ventaDetalle && !cargandoDetalle && (
          <div className="space-y-2">
            {ventaDetalle.detalles.map((d) => (
              <div key={d.id} className="rounded-lg border border-gray-800 p-3 text-sm">
                <div className="flex justify-between text-gray-200">
                  <span>{d.cantidad}x {d.producto.nombre}{d.varianteSabor ? ` — ${d.varianteSabor}` : ''}{d.presentacionNombre ? ` — ${d.presentacionNombre}` : ''}</span>
                  <strong className="text-white">{moneda(Number(d.subtotal))}</strong>
                </div>
                <p className="text-xs text-gray-500">{moneda(Number(d.precioUnitario))} c/u</p>
                {d.adicionales.length > 0 && (
                  <div className="mt-1 space-y-0.5 border-t border-gray-800 pt-1">
                    {d.adicionales.map((a, i) => (
                      <div key={i} className="flex justify-between text-xs text-gray-400">
                        <span>+ {a.cantidad}x {a.nombre}</span>
                        <span>{moneda(Number(a.subtotal))}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {!ventaDetalle.detalles.length && <p className="py-6 text-center text-gray-500">Esta venta no tiene productos.</p>}
          </div>
        )}
      </div>
    </div>
  )}
  </main></AuthGuard>;
}
