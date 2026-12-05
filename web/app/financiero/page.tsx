'use client';
import { useNotificar } from '@/components/Notificaciones';
import { useEffect, useMemo, useState } from 'react';
import api from '@/lib/api';
import { Plus, TrendingUp, TrendingDown, DollarSign, ShoppingCart, Printer, Wallet, CreditCard, Smartphone, Edit, Trash2, Boxes } from 'lucide-react';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import DialogoSistema from '@/components/DialogoSistema';
import AlertaSistema from '@/components/AlertaSistema';
import { CabeceraSeccion } from '@/components/ResumenVisual';
import ExcelDownload from '@/components/ExcelDownload';
import EstadosFinancieros from '@/components/EstadosFinancieros';
import CuentaPucSelector from '@/components/CuentaPucSelector';
import PanelContable from '@/components/PanelContable';
import { useAuthStore } from '@/store/authStore';

type Periodo = 'hoy' | 'semana' | 'mes' | 'anio' | 'personalizado';

const ETIQUETAS_METODO: Record<string, string> = {
  EFECTIVO: 'Efectivo', TARJETA: 'Tarjeta', TRANSFERENCIA: 'Transferencia', NEQUI: 'Nequi', DAVIPLATA: 'Daviplata',
};
const ICONOS_METODO: Record<string, any> = {
  EFECTIVO: Wallet, TARJETA: CreditCard, TRANSFERENCIA: Smartphone, NEQUI: Smartphone, DAVIPLATA: Smartphone,
};

function calcularRango(periodo: Periodo, desdePersonalizado: string, hastaPersonalizado: string): { desde?: string; hasta?: string } {
  const ahora = new Date();
  if (periodo === 'hoy') {
    const inicio = new Date(ahora);
    inicio.setHours(0, 0, 0, 0);
    return { desde: inicio.toISOString(), hasta: ahora.toISOString() };
  }
  if (periodo === 'semana') {
    const inicio = new Date(ahora);
    inicio.setDate(ahora.getDate() - (ahora.getDay() + 6) % 7);
    inicio.setHours(0, 0, 0, 0);
    return { desde: inicio.toISOString(), hasta: ahora.toISOString() };
  }
  if (periodo === 'mes') {
    return { desde: new Date(ahora.getFullYear(), ahora.getMonth(), 1).toISOString(), hasta: ahora.toISOString() };
  }
  if (periodo === 'anio') {
    return { desde: new Date(ahora.getFullYear(), 0, 1).toISOString(), hasta: ahora.toISOString() };
  }
  return {
    desde: desdePersonalizado ? new Date(`${desdePersonalizado}T00:00:00`).toISOString() : undefined,
    hasta: hastaPersonalizado ? new Date(`${hastaPersonalizado}T23:59:59`).toISOString() : undefined,
  };
}

export default function FinancieroPage() {
  const { aviso, confirmar } = useNotificar();
  const usuario = useAuthStore(s => s.usuario);
  const [errorResumen,setErrorResumen] = useState('');
  const [errorMovimientos,setErrorMovimientos] = useState('');
  const [resumen, setResumen] = useState<any>(null);
  const [movimientos, setMovimientos] = useState<any[]>([]);
  const [modal, setModal] = useState(false);
  const [editando, setEditando] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorForm, setErrorForm] = useState('');
  const [codigoPuc, setCodigoPuc] = useState('');
  const [pagadoConRecaudo, setPagadoConRecaudo] = useState(false);
  const [periodo, setPeriodo] = useState<Periodo>('mes');
  const [desdePersonalizado, setDesdePersonalizado] = useState('');
  const [hastaPersonalizado, setHastaPersonalizado] = useState('');
  const [periodoMovs, setPeriodoMovs] = useState<Periodo>('mes');
  const [desdeMovsPersonalizado, setDesdeMovsPersonalizado] = useState('');
  const [hastaMovsPersonalizado, setHastaMovsPersonalizado] = useState('');
  const [filtroMovimientos, setFiltroMovimientos] = useState<'todos' | 'VENTA' | 'COSTO_VENTA' | 'EGRESOS' | 'ANULADOS'>('todos');
  const [form, setForm] = useState({
    tipo: 'EGRESO',
    categoria: 'OTROS',
    descripcion: '',
    monto: '',
    fecha: '',
  });

  const fechaLocal = (fechaIso: string) => {
    const d = new Date(fechaIso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };

  const rango = calcularRango(periodo, desdePersonalizado, hastaPersonalizado);
  const rangoMovs = calcularRango(periodoMovs, desdeMovsPersonalizado, hastaMovsPersonalizado);

  // Una anulación de venta no se borra, queda como el movimiento contrario
  // (EGRESO/VENTA en vez de INGRESO/VENTA) para no perder el rastro — se
  // reconoce por esa descripción.
  const esAnulacion = (m: any) => typeof m.descripcion === 'string' && m.descripcion.startsWith('Anulación de venta');

  const movimientosFiltrados = useMemo(() => {
    if (filtroMovimientos === 'todos') return movimientos;
    if (filtroMovimientos === 'ANULADOS') return movimientos.filter(esAnulacion);
    if (filtroMovimientos === 'EGRESOS') return movimientos.filter((m) => m.tipo === 'EGRESO' && m.categoria !== 'COSTO_VENTA' && !esAnulacion(m));
    return movimientos.filter((m) => m.categoria === filtroMovimientos);
  }, [movimientos, filtroMovimientos]);

  useEffect(() => {
    cargarResumen();
    const intervalo = setInterval(cargarResumen, 10000);
    return () => clearInterval(intervalo);
  }, [periodo, desdePersonalizado, hastaPersonalizado]);

  useEffect(() => {
    cargarMovimientos();
    const intervalo = setInterval(cargarMovimientos, 10000);
    return () => clearInterval(intervalo);
  }, [periodoMovs, desdeMovsPersonalizado, hastaMovsPersonalizado]);

  const cargarResumen = async () => {
    const params: any = {};
    if (rango.desde) params.fechaDesde = rango.desde;
    if (rango.hasta) params.fechaHasta = rango.hasta;
    try { const { data } = await api.get('/financiero/resumen', { params }); setResumen(data); setErrorResumen(''); }
    catch { setErrorResumen('No se pudo actualizar el resumen. Los valores anteriores pueden estar desactualizados.'); }
  };

  const cargarMovimientos = async () => {
    const params: any = {};
    if (rangoMovs.desde) params.fechaDesde = rangoMovs.desde;
    if (rangoMovs.hasta) params.fechaHasta = rangoMovs.hasta;
    try { const { data } = await api.get('/financiero/movimientos', { params }); setMovimientos(data); setErrorMovimientos(''); }
    catch { setErrorMovimientos('No se pudieron actualizar los movimientos. Reintenta antes de consultar los totales.'); }
  };

  const cargarDatos = () => {
    cargarResumen();
    cargarMovimientos();
  };



  const abrirModalNuevo = () => {
    setCodigoPuc('');
    setPagadoConRecaudo(false);
    setEditando(null);
    setForm({ tipo: 'EGRESO', categoria: 'OTROS', descripcion: '', monto: '', fecha: '' });
    setErrorForm('');
    setModal(true);
  };

  const abrirModalEditar = (mov: any) => {
    setCodigoPuc('');
    setPagadoConRecaudo(mov.pagadoConRecaudo === true);
    setEditando(mov);
    setForm({ tipo: mov.tipo, categoria: mov.categoria, descripcion: mov.descripcion, monto: String(mov.monto), fecha: fechaLocal(mov.fecha) });
    setErrorForm('');
    setModal(true);
  };

  const registrar = async () => {
    if (!form.descripcion || !form.monto) return;
    setLoading(true);
    setErrorForm('');
    try {
      if (editando) {
        await api.patch(`/financiero/movimiento/${editando.id}`, {
          ...(codigoPuc ? { codigoPuc } : {}),
          pagadoConRecaudo,
          categoria: form.categoria,
          descripcion: form.descripcion,
          monto: Number(form.monto),
          ...(form.fecha ? { fecha: new Date(`${form.fecha}T12:00:00`).toISOString() } : {}),
        });
      } else {
        await api.post('/financiero/movimiento', {
          ...(codigoPuc ? { codigoPuc } : {}),
          pagadoConRecaudo: form.tipo === 'EGRESO' && pagadoConRecaudo,
          tipo: form.tipo,
          categoria: form.categoria,
          descripcion: form.descripcion,
          monto: Number(form.monto),
          ...(form.fecha ? { fecha: new Date(`${form.fecha}T12:00:00`).toISOString() } : {}),
        });
      }
      setModal(false);
      setEditando(null);
      setForm({ tipo: 'EGRESO', categoria: 'OTROS', descripcion: '', monto: '', fecha: '' });
      cargarDatos();
    } catch (e: any) {
      setErrorForm(e?.response?.data?.message || 'No se pudo guardar el movimiento');
    } finally {
      setLoading(false);
    }
  };

  const eliminarMovimiento = async (mov: any) => {
    if (!(await confirmar(`Se va a eliminar "${mov.descripcion}" por $${Number(mov.monto).toLocaleString()}. No se puede deshacer.`, { titulo: 'Eliminar movimiento', textoConfirmar: 'Sí, eliminar', peligroso: true }))) return;
    try {
      await api.delete(`/financiero/movimiento/${mov.id}`);
      cargarDatos();
    } catch (e: any) {
      aviso(e?.response?.data?.message || 'No se pudo eliminar el movimiento.', 'error');
    }
  };

  const categorias = [
    'COMPRA_INSUMOS', 'NOMINA', 'SERVICIOS',
    'ARRIENDO', 'MANTENIMIENTO', 'IMPUESTOS', 'OTROS'
  ];

  return (
    <AuthGuard>
      <div className="min-h-screen bg-gray-950 flex flex-col">
        <div className="no-imprimir">
          <Navbar />
        </div>

        <div className="mx-auto w-full max-w-[1500px] flex-1 p-4 md:p-7 space-y-6">
          <CabeceraSeccion etiqueta="Control del negocio" titulo="Finanzas" descripcion="Consulta el periodo, revisa tus saldos y accede al detalle de cada movimiento." acciones={<button type="button" className="pp-button pp-button-primary" onClick={abrirModalNuevo}><Plus size={17}/>Registrar movimiento</button>}/>
          {(errorResumen||errorMovimientos)&&<AlertaSistema tipo="advertencia">{errorResumen} {errorMovimientos}<button type="button" className="pp-button ml-3" onClick={cargarDatos}>Actualizar datos</button></AlertaSistema>}
          {/* Filtro de periodo + descargar/imprimir */}
          <div className="no-imprimir flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {([
                ['hoy', 'Hoy'],
                ['semana', 'Esta semana'],
                ['mes', 'Este mes'],
                ['anio', 'Este año'],
                ['personalizado', 'Personalizado'],
              ] as [Periodo, string][]).map(([valor, etiqueta]) => (
                <button
                  key={valor}
                  onClick={() => setPeriodo(valor)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    periodo === valor ? 'bg-orange-500 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'
                  }`}
                >
                  {etiqueta}
                </button>
              ))}
              {periodo === 'personalizado' && (
                <div className="flex items-center gap-2 ml-1">
                  <input
                    type="date"
                    value={desdePersonalizado}
                    onChange={(e) => setDesdePersonalizado(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-sm focus:outline-none focus:border-orange-500"
                  />
                  <span className="text-gray-500 text-sm">a</span>
                  <input
                    type="date"
                    value={hastaPersonalizado}
                    onChange={(e) => setHastaPersonalizado(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-sm focus:outline-none focus:border-orange-500"
                  />
                </div>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => window.print()}
                className="flex items-center gap-2 bg-gray-800 hover:bg-gray-700 text-white text-sm font-medium rounded-lg px-3 py-2 transition-colors"
              >
                <Printer size={16} />
                Imprimir
              </button>
              <ExcelDownload url="/financiero/exportar" filename={`reporte-financiero-${periodo}.xlsx`} params={{ ...(rango.desde ? { fechaDesde: rango.desde } : {}), ...(rango.hasta ? { fechaHasta: rango.hasta } : {}) }} />
            </div>
          </div>

          {/* KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="bg-green-500/10 p-2 rounded-lg">
                  <TrendingUp size={18} className="text-green-400" />
                </div>
                <span className="text-gray-400 text-sm">Ingresos cobrados netos</span>
              </div>
              <div className="text-2xl font-bold text-white">${resumen?.totalIngresos?.toLocaleString() || 0}</div>
            </div>

            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="bg-red-500/10 p-2 rounded-lg">
                  <TrendingDown size={18} className="text-red-400" />
                </div>
                <span className="text-gray-400 text-sm">Total egresos</span>
              </div>
              <div className="text-2xl font-bold text-white">${resumen?.totalEgresos?.toLocaleString() || 0}</div>
            </div>

            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="bg-blue-500/10 p-2 rounded-lg">
                  <Boxes size={18} className="text-blue-300" />
                </div>
                <span className="text-gray-400 text-sm">Compras de inventario</span>
              </div>
              <div className="text-2xl font-bold text-white">${resumen?.totalComprasInventario?.toLocaleString() || 0}</div>
              <div className="text-gray-500 text-xs mt-1">Salen de la cuenta; el costo se reconoce al vender</div>
            </div>

            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="bg-orange-500/10 p-2 rounded-lg">
                  <DollarSign size={18} className="text-orange-500" />
                </div>
                <span className="text-gray-400 text-sm">Resultado registrado</span>
              </div>
              <div className={`text-2xl font-bold ${(resumen?.utilidad || 0) >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                ${resumen?.utilidad?.toLocaleString() || 0}
              </div>
              <p className="mt-1 text-xs text-gray-400">Incluye obligaciones registradas. Sus abonos no vuelven a generar gasto.</p>
            </div>

            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <div className="bg-blue-500/10 p-2 rounded-lg">
                  <ShoppingCart size={18} className="text-blue-400" />
                </div>
                <span className="text-gray-400 text-sm">Ventas hoy</span>
              </div>
              <div className="text-2xl font-bold text-white">${resumen?.totalVentasHoy?.toLocaleString() || 0}</div>
              <div className="text-gray-500 text-xs mt-1">{resumen?.cantidadPedidosHoy || 0} pedidos</div>
            </div>
          </div>

          <EstadosFinancieros desde={rango.desde} hasta={rango.hasta} />
          <PanelContable registrar={abrirModalNuevo} puedeNomina={usuario?.rol === "ADMIN_EMPRESA"} />

          {/* Ventas por forma de pago */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-white font-semibold">Ventas por forma de pago</h2>
              <span className="text-gray-500 text-sm">Total del periodo: ${(resumen?.totalVentasRango || 0).toLocaleString()} · {resumen?.cantidadPedidosRango || 0} pedidos</span>
            </div>
            {!resumen?.ventasPorMetodoPago?.length ? (
              <p className="text-gray-500 text-sm text-center py-6">Sin ventas registradas en este periodo</p>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
                {resumen.ventasPorMetodoPago.map((v: any) => {
                  const Icono = ICONOS_METODO[v.metodo] || Wallet;
                  const porcentaje = resumen.totalVentasRango > 0 ? Math.round((v.total / resumen.totalVentasRango) * 100) : 0;
                  return (
                    <div key={v.metodo} className="bg-gray-800 rounded-lg p-3">
                      <div className="flex items-center gap-2 mb-2">
                        <Icono size={15} className="text-orange-400" />
                        <span className="text-gray-400 text-xs">{ETIQUETAS_METODO[v.metodo] || v.metodo}</span>
                      </div>
                      <div className="text-white font-bold text-sm">${Number(v.total).toLocaleString()}</div>
                      <div className="text-gray-500 text-xs mt-0.5">{porcentaje}%</div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Movimientos */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl">
            <div className="p-4 border-b border-gray-800 flex items-center justify-between flex-wrap gap-3">
              <h2 className="text-white font-semibold">Movimientos financieros</h2>
              <button
                onClick={abrirModalNuevo}
                className="no-imprimir flex items-center gap-2 bg-orange-500 hover:bg-orange-600 text-white text-sm font-medium rounded-lg px-3 py-2 transition-colors"
              >
                <Plus size={16} />
                Registrar movimiento
              </button>
            </div>

            <div className="no-imprimir px-4 pt-3 flex flex-wrap items-center gap-2">
              {([
                ['hoy', 'Hoy'],
                ['semana', 'Esta semana'],
                ['mes', 'Este mes'],
                ['anio', 'Este año'],
                ['personalizado', 'Personalizado'],
              ] as [Periodo, string][]).map(([valor, etiqueta]) => (
                <button
                  key={valor}
                  onClick={() => setPeriodoMovs(valor)}
                  className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    periodoMovs === valor ? 'bg-orange-500 text-white' : 'bg-gray-800 text-gray-400 hover:text-white'
                  }`}
                >
                  {etiqueta}
                </button>
              ))}
              {periodoMovs === 'personalizado' && (
                <div className="flex items-center gap-2 ml-1">
                  <input
                    type="date"
                    value={desdeMovsPersonalizado}
                    onChange={(e) => setDesdeMovsPersonalizado(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-sm focus:outline-none focus:border-orange-500"
                  />
                  <span className="text-gray-500 text-sm">a</span>
                  <input
                    type="date"
                    value={hastaMovsPersonalizado}
                    onChange={(e) => setHastaMovsPersonalizado(e.target.value)}
                    className="bg-gray-800 border border-gray-700 rounded-lg px-2 py-1.5 text-white text-sm focus:outline-none focus:border-orange-500"
                  />
                </div>
              )}
            </div>

            <div className="no-imprimir px-4 pt-2 flex flex-wrap gap-1.5">
              {([
                ['todos', 'Todos'],
                ['VENTA', 'Ventas'],
                ['COSTO_VENTA', 'Costos de venta'],
                ['EGRESOS', 'Egresos'],
                ['ANULADOS', 'Anulados'],
              ] as [typeof filtroMovimientos, string][]).map(([valor, etiqueta]) => (
                <button
                  key={valor}
                  onClick={() => setFiltroMovimientos(valor)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    filtroMovimientos === valor
                      ? 'bg-orange-500/15 text-orange-400 border border-orange-500/30'
                      : 'bg-gray-800 text-gray-400 border border-transparent hover:text-white'
                  }`}
                >
                  {etiqueta}
                </button>
              ))}
            </div>

            {movimientosFiltrados.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                {movimientos.length === 0 ? 'No hay movimientos registrados' : 'Ningún movimiento coincide con ese filtro'}
              </div>
            ) : (
              <div className="divide-y divide-gray-800">
                {movimientosFiltrados.map((mov) => {
                  const esEditable = mov.tipo === 'EGRESO' && !mov.protegido && !mov.pedidoId && !mov.compraGastoId;
                  return (
                    <div key={mov.id} className="p-4 flex items-center justify-between">
                      <div className="flex items-center gap-3">
                        <div className={`w-2 h-2 rounded-full ${mov.tipo === 'INGRESO' ? 'bg-green-400' : 'bg-red-400'}`} />
                        <div>
                          <div className="text-white text-sm font-medium">{mov.descripcion}</div>
                          {mov.costoCompleto === false && <p className="mt-1 text-xs text-amber-300">Costo parcial: hay productos sin costo histórico registrado.</p>}
                          <div className="text-gray-500 text-xs mt-0.5">
                            {mov.categoria} · {mov.usuario?.nombre} · {new Date(mov.fecha).toLocaleString('es-CO')}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className={`font-bold ${mov.tipo === 'INGRESO' ? 'text-green-400' : 'text-red-400'}`}>
                          {mov.tipo === 'INGRESO' ? '+' : '-'}${Number(mov.monto).toLocaleString()}
                        </div>
                        {esEditable && (
                          <>
                            <button
                              onClick={() => abrirModalEditar(mov)}
                              className="no-imprimir text-gray-500 hover:text-white transition-colors"
                              title="Editar movimiento"
                            >
                              <Edit size={15} />
                            </button>
                            <button
                              onClick={() => eliminarMovimiento(mov)}
                              className="no-imprimir text-gray-500 hover:text-red-400 transition-colors"
                              title="Eliminar movimiento"
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Modal */}
        {modal && (
          <DialogoSistema titulo={editando ? 'Editar movimiento' : 'Registrar movimiento'} ancho="grande" ocupado={loading} onCancelar={()=>{setModal(false);setEditando(null);}}>
              <div className="space-y-4">
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Tipo</label>
                  <select
                    value={form.tipo}
                    disabled={!!editando}
                    onChange={(e) => { setCodigoPuc(''); setForm({ ...form, tipo: e.target.value }); }}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500 disabled:opacity-50"
                  >
                    <option value="INGRESO">Ingreso</option>
                    <option value="EGRESO">Egreso</option>
                  </select>
                  {editando && <p className="text-gray-500 text-xs mt-1">Solo se pueden editar egresos.</p>}
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Categoría</label>
                  <select
                    value={form.categoria}
                    onChange={(e) => { setCodigoPuc(''); setForm({ ...form, categoria: e.target.value }); }}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                  >
                    {categorias.map(cat => (
                      <option key={cat} value={cat}>{cat.replace('_', ' ')}</option>
                    ))}
                  </select>
                </div>
                <div>
                  {!['VENTA', 'COSTO_VENTA', 'COMPRA_INSUMOS', 'COMPRA_MERCANCIA'].includes(form.categoria) && <CuentaPucSelector tipo={form.tipo} value={codigoPuc} onChange={setCodigoPuc} />}
                  <label className="mt-3 block text-sm text-gray-400 mb-1">Descripción</label>
                  <input
                    type="text"
                    value={form.descripcion}
                    onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                    placeholder="Descripción del movimiento"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Monto</label>
                  <input
                    type="number"
                    value={form.monto}
                    onChange={(e) => setForm({ ...form, monto: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="block text-sm text-gray-400 mb-1">Fecha {!editando && <span className="text-gray-600">(opcional, por defecto hoy)</span>}</label>
                  <input
                    type="date"
                    value={form.fecha}
                    onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                    className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              {form.tipo === 'EGRESO' && <label className="mt-4 block rounded-xl border border-orange-500/25 bg-orange-500/5 p-3 text-sm"><span className="flex items-center gap-2"><input type="checkbox" checked={pagadoConRecaudo} onChange={e => setPagadoConRecaudo(e.target.checked)} />Pagado con dinero del recaudo</span><span className="mt-1 block text-xs text-gray-400">Marca solo si salió del efectivo ya retirado de caja. Se descontará del disponible para consignar de la semana del gasto.</span></label>}
              {errorForm && (
                <div className="bg-red-500/10 border border-red-500/20 text-red-400 rounded-lg p-3 mt-4 text-sm">
                  {errorForm}
                </div>
              )}

              <div className="pp-dialog-actions">
                <button
                  onClick={() => { setModal(false); setEditando(null); }}
                  className="flex-1 bg-gray-800 hover:bg-gray-700 text-white rounded-lg py-3 transition-colors"
                >
                  Cancelar
                </button>
                <button
                  onClick={registrar}
                  disabled={loading}
                  className="flex-1 bg-orange-500 hover:bg-orange-600 disabled:bg-orange-500/50 text-white font-bold rounded-lg py-3 transition-colors"
                >
                  {loading ? 'Guardando...' : 'Guardar'}
                </button>
              </div>
          </DialogoSistema>
        )}
      </div>
    </AuthGuard>
  );
}
