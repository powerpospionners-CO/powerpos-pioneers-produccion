'use client';
import { useEffect, useMemo, useState } from 'react';
import { CabeceraSeccion, Indicador, SinDatos, EtiquetaEstado } from '@/components/ResumenVisual';
import DialogoSistema from '@/components/DialogoSistema';
import MetaDistribuidor from '@/components/MetaDistribuidor';
import { estadoPedidoDistribuidor, resumenComisiones } from '@/lib/presentacionDistribuidor';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import { useAuthStore } from '@/store/authStore';
import { useNotificar } from '@/components/Notificaciones';
import api from '@/lib/api';
import { useBorradorVenta, useCampoBorrador } from '@/lib/useBorradorVenta';
import { generarClaveVenta } from '@/lib/colaOfflineVentas';
import { moneda } from '@/lib/formato';
import { buscarProductosDistribuidor, unidadVentaDistribuidor, tieneExistenciasDistribuidor, maximoCantidadDistribuidor } from '@/lib/catalogoDistribuidor';
import { Ban, List, Minus, Pencil, Plus, Search, Trash2, Truck, Copy, Package, ShoppingBag, Wallet, LayoutDashboard } from 'lucide-react';

type Presentacion = { id: number; nombre: string; precio: string; factorUnidades: number };
type Producto = {
  id: number; nombre: string; precio: string; codigoBarras?: string | null;
  imagen?: string | null; disponible: boolean; ventaGranel?: boolean; unidadGranel?: string | null;
  stockActual: number;
  categoria: { nombre: string };
  presentaciones?: Presentacion[];
  codigosBarras?: Referencia[];
};
// Referencia del producto (sabor, color, talla…) que pide el cliente.
type Referencia = { id: number; codigoBarras: string; sabor: string };
type ItemCarrito = { key: string; productoId: number; presentacionId: number | null; codigoVarianteId?: number | null; nombre: string; precio: number; cantidad: number };
const claveLinea = (productoId: number, presentacionId: number | null, codigoVarianteId?: number | null) => codigoVarianteId ? `${productoId}:ref:${codigoVarianteId}` : `${productoId}:${presentacionId ?? 'base'}`;
type Pedido = {
  id: number; numero: string; estado: string; total: string; comisionMonto: string; comisionPorcentaje: string;
  descuento?: number; totalAntesDescuento?: number;
  responsableCredito?: string; modalidad?: string; revision?: number; estadoGestion?: string; saldoPendiente?: number; entregado?: boolean; comisionDisponible?: boolean;
  clienteId?: number; liquidacionId: number | null; clienteReferencia: string | null; creadoEn: string;
};
type DetallePedido = Pedido & { detalles: { id: number; productoId: number; presentacionId: number | null; codigoVarianteId?: number | null; cantidad: number; precioUnitario: string; subtotal: string; presentacionNombre: string | null; producto: { nombre: string } }[] };

export default function DistribuidorPage() {
  const { usuario } = useAuthStore();
  const { aviso, confirmar } = useNotificar();
  const permitido = usuario?.rol === 'DISTRIBUIDOR';

  const [vista, setVista] = useState('inicio');
  const [filtroEstado, setFiltroEstado] = useState('todos');
  const [filtroOrigen, setFiltroOrigen] = useState('todos');
  const [filtroCategoria, setFiltroCategoria] = useState('');
  const [cargando, setCargando] = useState(true);
  const [errorPedidos, setErrorPedidos] = useState('');
  const [productos, setProductos] = useState<Producto[]>([]);
  const [clientes, setClientes] = useState<{ id: number; nombre: string; documento: string | null }[]>([]);
  const [errorClientes, setErrorClientes] = useState('');
  const [cantidadesEditadas, setCantidadesEditadas] = useState<Record<string, string>>({});
  const [busqueda, setBusqueda] = useState('');
  const borrador = useBorradorVenta('distribuidor', { carrito: [] as ItemCarrito[], clienteReferencia: '', clienteId: 0, modalidad: 'PAGO_ANTES', solicitud: null as Record<string, any> | null, edicion: null as { id: number; numero: string; revision: number; precios?: Record<string, number>; comisionPorcentaje?: number } | null });
  const [edicion, setEdicion] = useCampoBorrador(borrador, 'edicion');
  const [carrito, setCarrito] = useCampoBorrador(borrador, 'carrito');
  const [ultimoAgregado, setUltimoAgregado] = useState<{ key: string } | null>(null);
  const [modalidad, setModalidad] = useCampoBorrador(borrador, 'modalidad');
  const [compatible, setCompatible] = useState(false);
  const [clienteId, setClienteId] = useCampoBorrador(borrador, 'clienteId');
  const [clienteReferencia, setClienteReferencia] = useCampoBorrador(borrador, 'clienteReferencia');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');

  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [detalle, setDetalle] = useState<DetallePedido | null>(null);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [anulandoId, setAnulandoId] = useState<number | null>(null);

  useEffect(() => {
    if (!permitido) return;
    let activo = true;
    const refrescarProductos = () => api.get('/productos').then(r => { if (activo) setProductos(r.data); }).catch(() => undefined);
    void refrescarProductos();
    const productosTimer = setInterval(refrescarProductos, 30000);
    window.addEventListener('focus', refrescarProductos);
    void cargarClientes();
    api.get('/pedidos-distribuidor/modalidades').then(r=>setCompatible(r.data.flujoCaja===true)).catch(()=>setCompatible(false));
    void cargarPedidos();
    const timer=setInterval(()=>{void cargarPedidos();api.get('/pedidos-distribuidor/modalidades').then(r=>setCompatible(r.data.flujoCaja===true)).catch(()=>setCompatible(false));},5000);
    return ()=>{ activo = false; clearInterval(timer); clearInterval(productosTimer); window.removeEventListener('focus', refrescarProductos); };
  }, [permitido]);

  const cargarClientes = async () => {
    setErrorClientes('');
    try {
      const { data } = await api.get('/clientes/para-distribuidor');
      setClientes(data);
    } catch {
      setErrorClientes('No se pudieron cargar los clientes.');
    }
  };

  const cargarPedidos = async () => {
    try {
      const { data } = await api.get('/pedidos-distribuidor');
      setPedidos(data); setErrorPedidos('');
    } catch { setErrorPedidos('No se pudieron actualizar tus pedidos. Reintenta para consultar sus estados actuales.'); } finally { setCargando(false); }
  };

  const resultados = useMemo(() => buscarProductosDistribuidor(productos.filter(p=>!filtroCategoria||p.categoria?.nombre===filtroCategoria), busqueda), [productos, busqueda, filtroCategoria]);
  const unidadLinea = (linea: ItemCarrito) => unidadVentaDistribuidor(productos.find(p => p.id === linea.productoId), linea.presentacionId);
  const maximoLinea = (linea: ItemCarrito, actual = carrito) => maximoCantidadDistribuidor(productos.find(p => p.id === linea.productoId), linea, actual);

  const agregar = (producto: Producto, presentacion: Presentacion | null, referencia: Referencia | null = null) => {
    const unidadesEnCarrito = carrito.filter(l => l.productoId === producto.id).reduce((s, l) => s + l.cantidad * (producto.presentaciones?.find(p => p.id === l.presentacionId)?.factorUnidades ?? 1), 0);
    if (!tieneExistenciasDistribuidor({ stockActual: Number(producto.stockActual) - unidadesEnCarrito }, presentacion?.factorUnidades ?? 1)) {
      aviso('No hay existencias suficientes para agregar más de este producto.', 'error'); return;
    }
    const key = claveLinea(producto.id, presentacion?.id ?? null, referencia?.id);
    setUltimoAgregado({ key });
    setCarrito((actual) => {
      const existe = actual.find((l) => l.key === key);
      if (existe) return actual.map((l) => (l.key === key ? { ...l, cantidad: Math.min(maximoLinea(l, actual), l.cantidad + 1) } : l));
      return [...actual, {
        key, productoId: producto.id, presentacionId: presentacion?.id ?? null, codigoVarianteId: referencia?.id ?? null,
        nombre: presentacion ? `${producto.nombre} — ${presentacion.nombre}` : referencia ? `${producto.nombre} — ${referencia.sabor}` : producto.nombre,
        precio: edicion?.precios?.[key] ?? Number(presentacion ? presentacion.precio : producto.precio),
        cantidad: 1,
      }];
    });
  };

  const cambiarCantidad = (key: string, cantidad: number) => {
    setCantidadesEditadas(actual => { const nuevo = { ...actual }; delete nuevo[key]; return nuevo; });
    setCarrito((actual) => actual.map((l) => (l.key === key ? { ...l, cantidad: Math.max(0, Math.min(maximoLinea(l, actual), Math.floor(cantidad) || 1)) } : l)));
  };

  const quitar = (key: string) => setCarrito((actual) => actual.filter((l) => l.key !== key));

  const total = carrito.reduce((acc, l) => acc + l.precio * l.cantidad, 0);
  const comisionEstimada = total * (edicion?.comisionPorcentaje ?? usuario?.distribuidorComision ?? 0) / 100;

  const registrarPedido = async () => {
    if (!carrito.length || !compatible || enviando) return;
    setEnviando(true);
    setError('');
    try {
      // Un reintento conserva su clave; solo los pedidos nuevos se validan antes de enviarse.
      if (!borrador.almacen.getSnapshot().datos.solicitud) {
        const { data: vigentes } = await api.get<Producto[]>('/productos');
        setProductos(vigentes);
        const excedida = carrito.find(l => l.cantidad < 1 || l.cantidad > maximoCantidadDistribuidor(vigentes.find(p => p.id === l.productoId), l, carrito));
        if (excedida) throw new Error('Revisa la cantidad de ' + excedida.nombre + ': las existencias disponibles cambiaron. Ajusta la cantidad o retira el producto.');
      }
      const datos = borrador.almacen.getSnapshot().datos.solicitud ?? {
        items: carrito.map((l) => ({ productoId: l.productoId, presentacionId: l.presentacionId, ...(l.codigoVarianteId ? { codigoVarianteId: l.codigoVarianteId } : {}), cantidad: l.cantidad })),
        clienteReferencia: clienteReferencia || undefined,
        clienteId: clienteId || undefined,
        ...(edicion ? { revision: edicion.revision, pedidoEdicionId: edicion.id } : {}),
        modalidad, clave: generarClaveVenta(),
      };
      borrador.almacen.set('solicitud', datos);
      if(borrador.almacen.getSnapshot().error)throw new Error(borrador.almacen.getSnapshot().error);
      if (datos.pedidoEdicionId) await api.patch(`/pedidos-distribuidor/${datos.pedidoEdicionId}`, datos);
      else await api.post('/pedidos-distribuidor',datos);
      borrador.almacen.reiniciar();
      setCarrito([]);
      setUltimoAgregado(null);
      setCantidadesEditadas({});
      setClienteReferencia('');
      aviso(datos.pedidoEdicionId ? 'Pedido actualizado. La cajera verá la corrección.' : 'Pedido enviado a la cajera. La mercancía queda pendiente de retiro.', 'exito');
      await cargarPedidos(); setVista('pedidos');
    } catch (e: any) {
      if(e?.response?.status>=400 && e?.response?.status<500)borrador.almacen.set('solicitud',null);
      setError(e?.response?.data?.message || e.message || 'No se pudo confirmar el pedido. Reintenta la misma solicitud.');
    } finally {
      setEnviando(false);
    }
  };

  const verDetalle = async (pedido: Pedido) => {
    setCargandoDetalle(true);
    try {
      const { data } = await api.get(`/pedidos-distribuidor/${pedido.id}`);
      setDetalle(data);
    } catch {
      aviso('No se pudo cargar el detalle de ese pedido.', 'error');
    } finally {
      setCargandoDetalle(false);
    }
  };

  const anular = async (pedido: Pedido) => {
    if (!(await confirmar(`¿Cancelar el pedido ${pedido.numero} que está pendiente de retiro?`, { titulo: 'Cancelar pedido', textoConfirmar: 'Cancelar pedido', peligroso: true }))) return;
    setAnulandoId(pedido.id);
    try {
      await api.patch(`/pedidos-distribuidor/${pedido.id}/anular`);
      if (edicion?.id === pedido.id) { borrador.almacen.reiniciar(); setCantidadesEditadas({}); }
      aviso('Pedido cancelado.', 'exito');
      await cargarPedidos();
    } catch (e: any) {
      aviso(e?.response?.data?.message || 'No se pudo anular el pedido.', 'error');
    } finally {
      setAnulandoId(null);
    }
  };

  const editarPedido = async (pedido: Pedido) => {
    if (enviando || borrador.datos.solicitud) return;
    if (carrito.length && !await confirmar('¿Reemplazar los productos que estás preparando por los de este pedido?', { titulo: 'Editar pedido', textoConfirmar: 'Abrir pedido' })) return;
    setEnviando(true);
    try {
      const { data } = await api.get<DetallePedido>(`/pedidos-distribuidor/${pedido.id}`);
      if (data.estadoGestion !== 'PENDIENTE_RETIRO') { aviso('Este pedido ya no está pendiente de retiro. Actualiza la lista.', 'error'); await cargarPedidos(); return; }
      borrador.almacen.reiniciar();
      setCarrito(data.detalles.map(d => ({ key: claveLinea(d.productoId, d.presentacionId, d.codigoVarianteId), productoId: d.productoId, presentacionId: d.presentacionId, codigoVarianteId: d.codigoVarianteId ?? null, cantidad: d.cantidad, precio: Number(d.precioUnitario), nombre: d.producto.nombre + (d.presentacionNombre ? ` — ${d.presentacionNombre}` : '') })));
      setClienteReferencia(data.clienteReferencia || '');
      setClienteId(data.clienteId || 0);
      setModalidad(data.modalidad || 'PAGO_ANTES');
      setVista('nuevo');
      setEdicion({ id: data.id, numero: data.numero, revision: data.revision ?? 0, precios: Object.fromEntries(data.detalles.map(d => [claveLinea(d.productoId, d.presentacionId, d.codigoVarianteId), Number(d.precioUnitario)])), comisionPorcentaje: Number(data.comisionPorcentaje) });
      setCantidadesEditadas({}); setUltimoAgregado(null); setError(''); setBusqueda('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch { aviso('No se pudo abrir el pedido para editar.', 'error'); }
    finally { setEnviando(false); }
  };

  if (!permitido) {
    return <AuthGuard><main className="min-h-screen bg-gray-950 text-white"><Navbar /><div className="p-8 text-center text-gray-400">No tienes acceso a esta sección.</div></main></AuthGuard>;
  }

  const comisiones = resumenComisiones(pedidos);
  const pedidosVisibles = pedidos.filter(p => (filtroEstado === 'todos' || (filtroEstado === 'pagados' ? p.comisionDisponible : filtroEstado === 'cancelados' ? p.estado === 'ANULADO' : p.estadoGestion === filtroEstado)) && (filtroOrigen === 'todos' || (filtroOrigen === 'referido' ? p.modalidad === 'REFERIDO' : p.modalidad !== 'REFERIDO')));
  const productosVisibles = (busqueda.trim() ? resultados : productos.filter(p => p.disponible && tieneExistenciasDistribuidor(p))).filter(p => !filtroCategoria || p.categoria?.nombre === filtroCategoria).slice(0, 24);
  const copiarCodigo = async () => {
    try { await navigator.clipboard.writeText(usuario?.distribuidorCodigo || ''); aviso('Código copiado. Compártelo con tus clientes.', 'exito'); }
    catch { aviso('No se pudo copiar. Puedes seleccionar el código y copiarlo manualmente.', 'error'); }
  };
  return (
    <AuthGuard>
      <main className="min-h-screen bg-gray-950 text-white">
        <Navbar />
        <div className="mx-auto max-w-6xl space-y-6 p-4 pb-24 md:p-7">
          <CabeceraSeccion etiqueta="Tu espacio comercial" titulo={`Hola, ${usuario?.nombre || 'distribuidor'}`} descripcion="Prepara pedidos, sigue tus ventas recomendadas y consulta tus comisiones." acciones={<div className="rounded-xl border border-gray-700 bg-gray-900 p-3"><small className="block text-gray-400">Tu código de recomendación</small><div className="flex items-center gap-4"><strong className="select-all text-lg tracking-wide">{usuario?.distribuidorCodigo || 'Sin código'}</strong><button type="button" className="pp-button" onClick={copiarCodigo} disabled={!usuario?.distribuidorCodigo}><Copy size={15} />Copiar</button></div></div>} />
          <nav className="pp-tabs" aria-label="Secciones del distribuidor" role="tablist">
            {([['inicio','Inicio',LayoutDashboard],['nuevo',edicion ? 'Editar pedido' : 'Nuevo pedido',ShoppingBag],['pedidos','Mis pedidos',Truck],['comisiones','Mis comisiones',Wallet]] as const).map(([id,label,Icon]) => <button key={id} type="button" role="tab" aria-selected={vista === id} aria-controls={'distribuidor-'+id} onClick={() => setVista(id)}><Icon size={17} />{label}{id === 'nuevo' && carrito.length > 0 && <span className="pp-badge">{carrito.length}</span>}</button>)}
          </nav>
          {errorPedidos && <div role="alert" className="powerpos-alerta rounded-xl border border-amber-600 p-4 text-sm text-amber-200">{errorPedidos}<button type="button" className="pp-button ml-3" onClick={() => void cargarPedidos()}>Reintentar</button></div>}
          {cargando && <p role="status" className="text-sm text-gray-400">Cargando tus pedidos y comisiones…</p>}
          {(vista === 'inicio' || vista === 'comisiones') && <section id={'distribuidor-'+vista} role="tabpanel" className="space-y-5">
            <MetaDistribuidor pedidos={pedidos} />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Indicador titulo="Disponible para liquidar" valor={moneda(comisiones.disponible)} detalle="Pedidos pagados, sin liquidación" tono="naranja" />
              <Indicador titulo="Comisión pendiente" valor={moneda(comisiones.pendiente)} detalle="Por confirmar en caja o recibir el pago" tono="azul" />
              <Indicador titulo="Comisión liquidada" valor={moneda(comisiones.liquidada)} detalle="Registrada en liquidaciones" tono="verde" />
              <Indicador titulo="Comisión en revisión" valor={moneda(comisiones.revision)} detalle="Requiere revisión; no está disponible" />
            </div>
            <div className="rounded-2xl border border-gray-800 bg-gray-900 p-5">
              <h2 className="text-lg font-bold">{vista === 'inicio' ? 'Tu siguiente venta comienza aquí' : 'Así se calcula tu comisión'}</h2>
              <p className="mt-2 max-w-3xl text-sm text-gray-400">Tu porcentaje actual es {usuario?.distribuidorComision || 0}%. Se aplica al valor final de los productos después del descuento, sin domicilio. Los créditos esperan al pago. Las ventas canceladas no generan comisión disponible.</p>
              <p className="mt-2 text-xs text-gray-400">Los totales corresponden a los pedidos cargados en este portal. Cada venta conserva el porcentaje con el que fue registrada.</p>
              {vista === 'inicio' && <div className="mt-5 flex flex-wrap gap-3"><button type="button" className="pp-button pp-button-primary" onClick={() => setVista('nuevo')}><Plus size={17} />Crear pedido</button><button type="button" className="pp-button" onClick={() => setVista('pedidos')}>Consultar pedidos</button></div>}
            </div>
            {vista === 'comisiones' && <div className="space-y-3">{!pedidos.length && !cargando && <SinDatos titulo="Aún no tienes comisiones" descripcion="Tus pedidos y las compras realizadas con tu código aparecerán aquí cuando se registren." />}{pedidos.map(p => { const e = estadoPedidoDistribuidor(p); return <article className="pp-pedido-card" key={p.id}><div className="pp-pedido-meta"><div><strong>{p.numero}</strong><p className="text-xs text-gray-400">{p.clienteReferencia || 'Cliente referido'} · {p.modalidad === 'REFERIDO' ? 'Compra recomendada' : 'Pedido del distribuidor'}</p></div><EtiquetaEstado tono={e.tono}>{e.texto}</EtiquetaEstado></div><dl className="pp-pedido-details"><div><dt>Valor final de productos</dt><dd>{moneda(Number(p.total))}</dd></div><div><dt>Comisión · {Number(p.comisionPorcentaje)}%</dt><dd className="text-orange-400">{moneda(Number(p.comisionMonto))}</dd></div></dl><button type="button" className="pp-button" onClick={() => verDetalle(p)}>Ver cálculo y productos</button></article>; })}</div>}
          </section>}
          <section id="distribuidor-nuevo" role="tabpanel" hidden={vista !== 'nuevo'} className="rounded-2xl border border-gray-800 bg-gray-900 p-4 sm:p-6">

            <h2 className="mb-3 flex items-center gap-2 text-lg font-bold"><Truck size={18} className="text-orange-500" /> {edicion ? `Editar pedido ${edicion.numero}` : 'Registrar pedido'}</h2>
            {edicion && <div className="mb-3 rounded-lg border border-amber-500/30 p-3 text-sm text-amber-200">
              Puedes corregir productos, cantidades, cliente y modalidad antes del retiro. Los productos existentes conservan su precio; los nuevos usan el precio del catálogo.
              <button type="button" disabled={enviando || !!borrador.datos.solicitud} onClick={() => { borrador.almacen.reiniciar(); setCantidadesEditadas({}); setError(''); }} className="mt-2 block underline">Salir de edición</button>
            </div>}
            {error && <div role="alert" className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</div>}

            {borrador.error && <p role="alert" className="mb-3 text-red-300">{borrador.error}</p>}
            {!compatible && <p className="mb-3 text-amber-200">Esperando conexión con caja. Actualiza la aplicación si el aviso continúa.</p>}
            {!!borrador.datos.solicitud && <div className="mb-3 text-amber-200">Hay un pedido pendiente de confirmar. Reintentarlo conserva la misma clave y evita duplicarlo.<button type="button" disabled={enviando} onClick={registrarPedido} className="ml-3 underline">Reintentar pedido</button></div>}
            <fieldset disabled={enviando || !!borrador.datos.solicitud}>
            <div className="relative">
              <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
                placeholder="Busca un producto por nombre o código de barras"
                className="w-full rounded-lg border border-gray-700 bg-gray-800 py-2.5 pl-9 pr-3 text-white"
              />
            </div>
            <label className="my-3 block text-sm text-gray-400">Categoría<select aria-label="Categoría de productos" className="ml-3 rounded-lg border border-gray-700 bg-gray-800 p-2" value={filtroCategoria} onChange={e => setFiltroCategoria(e.target.value)}><option value="">Todas</option>{[...new Set(productos.map(p => p.categoria?.nombre).filter(Boolean))].sort().map(c => <option key={c}>{c}</option>)}</select></label>
            <div className="pp-product-grid">
              {productosVisibles.map(p => <article className="pp-product-card" key={p.id}><div className="pp-product-photo">{p.imagen ? <img src={p.imagen} alt={p.nombre} loading="lazy" /> : <Package size={32} aria-label="Sin fotografía" />}</div><h3>{p.nombre}</h3><p>Existencias: {Number(p.stockActual).toLocaleString('es-CO')} {unidadVentaDistribuidor(p) || 'unidades'}</p><strong className="text-orange-400">{moneda(Number(p.precio))}{unidadVentaDistribuidor(p) ? '/'+unidadVentaDistribuidor(p) : ''}</strong>{p.codigosBarras?.length && !p.ventaGranel ? <div className="mt-1 w-full"><p className="mb-1 text-xs text-gray-400">Elige la referencia:</p><div className="flex flex-wrap gap-1">{p.codigosBarras.map(r => <button type="button" className="pp-button" key={r.id} onClick={() => agregar(p,null,r)}><Plus size={14} />{r.sabor}</button>)}</div></div> : <button type="button" className="pp-button" onClick={() => agregar(p,null)}><Plus size={15} />Agregar</button>}{p.presentaciones?.filter(pr => tieneExistenciasDistribuidor(p,pr.factorUnidades)).map(pr => <button className="pp-button" type="button" key={pr.id} onClick={() => agregar(p,pr)}>{pr.nombre} · {moneda(Number(pr.precio))}</button>)}</article>)}
            </div>
            {!productosVisibles.length && <SinDatos titulo="No hay productos disponibles con estos filtros" descripcion="Prueba otra búsqueda o categoría. Solo se muestran productos con existencias." />}
            <p className="mt-3 text-xs text-gray-400">Se muestran hasta 24 productos. Busca por nombre o código para encontrar los demás.</p>

            <div className="mt-4 space-y-2">
              {carrito.some(l => unidadLinea(l)) && <p className="text-sm text-orange-300">Para productos a granel, escribe el peso en gramos (1 kg = 1000 g) o el volumen en mililitros (1 l = 1000 ml). Las presentaciones empacadas se cuentan por unidad.</p>}
              {!carrito.length && <p className="py-4 text-center text-sm text-gray-500">Busca productos arriba para armar el pedido.</p>}
              {[...carrito].reverse().sort((a, b) => Number(b.key === ultimoAgregado?.key) - Number(a.key === ultimoAgregado?.key)).map((l) => (
                <div key={l.key} className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border border-gray-800 p-3 ${l.key === ultimoAgregado?.key ? 'ring-2 ring-orange-500' : ''}`}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-white">{l.nombre}</p>
                    <p className="text-xs text-gray-400">Disponible para esta selección: {maximoLinea(l).toLocaleString('es-CO')} {unidadLinea(l) || 'unidades'}</p>
                    <p className="text-xs text-gray-500">{moneda(l.precio)}{unidadLinea(l) ? ` por ${unidadLinea(l) === 'g' ? 'gramo' : 'mililitro'}` : ' c/u'}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button type="button" aria-label={`Reducir cantidad de ${l.nombre}`} disabled={l.cantidad <= 1} onClick={() => cambiarCantidad(l.key, l.cantidad - 1)} className="h-10 w-10 rounded-lg bg-gray-800 disabled:opacity-40"><Minus size={18} className="mx-auto" /></button>
                    <input aria-label={`${unidadLinea(l) ? `Cantidad en ${unidadLinea(l)}` : 'Cantidad'} de ${l.nombre}`} type="number" inputMode="numeric" min={1} max={maximoLinea(l)} step={1} value={cantidadesEditadas[l.key] ?? l.cantidad} onFocus={e => e.target.select()} onChange={e => {
                      if (e.target.value === '') { setCantidadesEditadas(actual => ({ ...actual, [l.key]: '' })); return; }
                      cambiarCantidad(l.key, Number(e.target.value));
                    }} onBlur={() => cambiarCantidad(l.key, l.cantidad)} className="h-10 w-16 rounded-lg border border-gray-700 bg-gray-800 text-center text-white" />
                    {unidadLinea(l) && <span className="text-xs text-gray-400">{unidadLinea(l)}</span>}
                    <button type="button" aria-label={`Aumentar cantidad de ${l.nombre}`} disabled={l.cantidad >= maximoLinea(l)} onClick={() => cambiarCantidad(l.key, l.cantidad + 1)} className="h-10 w-10 rounded-lg bg-gray-800 disabled:opacity-40"><Plus size={18} className="mx-auto" /></button>
                  </div>
                  <span className="w-24 shrink-0 text-right font-semibold text-white">{moneda(l.precio * l.cantidad)}</span>
                  <button type="button" aria-label={`Quitar ${l.nombre}`} onClick={() => quitar(l.key)} className="text-gray-500 hover:text-red-400"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>

            {carrito.length > 0 && (
              <div id="distribuidor-confirmar" className="mt-4 space-y-3 border-t border-gray-800 pt-4">
                <label className="block text-sm text-gray-300">Modalidad de retiro<select aria-label="Modalidad de retiro" value={modalidad} onChange={e=>setModalidad(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 p-3"><option value="PAGO_ANTES">Pagar antes de retirar la mercancía</option><option value="COBRO_POSTERIOR">Retirar y entregar el dinero después</option></select></label><p className="text-xs text-gray-400">La cajera confirmará la salida de la mercancía. La disponibilidad se verifica al retirar. La comisión se liquida aparte cuando el pedido esté pagado.</p>
                <label className="block text-sm text-gray-300">Cliente registrado
                  <select aria-label="Cliente registrado" value={clienteId || ''} onChange={e => {
                    const cliente = clientes.find(c => c.id === Number(e.target.value));
                    setClienteId(cliente?.id || 0);
                    setClienteReferencia(cliente ? `${cliente.nombre}${cliente.documento ? ` · ${cliente.documento}` : ''}`.slice(0,180) : '');
                  }} className="mt-1 w-full rounded-lg border border-gray-700 bg-gray-800 p-3">
                    <option value="">Seleccionar cliente (opcional)</option>
                    {clientes.map(c => <option key={c.id} value={c.id}>{c.nombre}{c.documento ? ` · ${c.documento}` : ''}</option>)}
                  </select>
                </label>
                {errorClientes && <p role="alert" className="text-sm text-red-300">{errorClientes} <button type="button" onClick={() => void cargarClientes()} className="underline">Reintentar</button></p>}
                <input aria-label="Cliente o referencia" maxLength={180} value={clienteReferencia} onChange={(e) => {setClienteReferencia(e.target.value);setClienteId(0);}} placeholder="Cliente o referencia (opcional)" className="w-full rounded-lg border border-gray-700 bg-gray-800 px-3 py-2 text-white" />
                <div className="flex items-center justify-between text-sm text-gray-400">
                  <span>Total del pedido</span><span className="text-lg font-bold text-white">{moneda(total)}</span>
                </div>
                <div className="flex items-center justify-between text-sm text-gray-400">
                  <span>Tu comisión estimada</span><span className="font-semibold text-orange-400">{moneda(comisionEstimada)}</span>
                </div>
                <button type="button" onClick={registrarPedido} disabled={enviando || !compatible} className="flex w-full items-center justify-center gap-2 rounded-lg bg-orange-500 py-3 font-bold text-white hover:bg-orange-600 disabled:opacity-50">
                  <Plus size={18} /> {enviando ? 'Guardando…' : edicion ? 'Guardar cambios del pedido' : 'Enviar pedido a caja'}
                </button>
              </div>
            )}
            </fieldset>
          </section>

          <section id="distribuidor-pedidos" role="tabpanel" hidden={vista !== 'pedidos'} className="space-y-4">
            <div className="flex flex-wrap items-end gap-3"><h2 className="mr-auto text-xl font-bold">Mis pedidos</h2><label className="text-sm text-gray-400">Estado<select className="ml-2 rounded-lg border border-gray-700 bg-gray-900 p-2" value={filtroEstado} onChange={e => setFiltroEstado(e.target.value)}><option value="todos">Todos</option><option value="PENDIENTE_RETIRO">Pendientes de caja y retiro</option><option value="PENDIENTE_PAGO">Pendientes de pago</option><option value="pagados">Pagados</option><option value="EN_REVISION">En revisión</option><option value="cancelados">Cancelados</option></select></label><label className="text-sm text-gray-400">Origen<select className="ml-2 rounded-lg border border-gray-700 bg-gray-900 p-2" value={filtroOrigen} onChange={e => setFiltroOrigen(e.target.value)}><option value="todos">Todos</option><option value="pedido">Mis pedidos</option><option value="referido">Compras recomendadas</option></select></label></div>
            <div className="grid gap-3 md:grid-cols-2">{pedidosVisibles.map(p => { const e = estadoPedidoDistribuidor(p); return <article key={p.id} className="pp-pedido-card"><div className="pp-pedido-meta"><strong>{p.numero}</strong><EtiquetaEstado tono={e.tono}>{e.texto}</EtiquetaEstado></div><p className="mt-2 text-sm">{p.clienteReferencia || 'Sin cliente indicado'}</p><p className="mt-1 text-xs text-gray-400">{new Date(p.creadoEn).toLocaleDateString('es-CO')} · {p.modalidad === 'REFERIDO' ? 'Compra recomendada' : 'Pedido propio'}</p><dl className="pp-pedido-details"><div><dt>Valor final</dt><dd>{moneda(Number(p.total))}</dd></div><div><dt>Comisión · {Number(p.comisionPorcentaje)}%</dt><dd className="text-orange-400">{moneda(Number(p.comisionMonto))}</dd></div></dl>{p.saldoPendiente != null && p.saldoPendiente > 0 && <p className="mb-3 text-sm text-amber-200">{p.responsableCredito === 'CLIENTE' ? 'Saldo del cliente' : 'Por entregar a caja'}: {moneda(p.saldoPendiente)}</p>}<div className="pp-actions"><button type="button" className="pp-button" onClick={() => verDetalle(p)}><List size={15} />Ver detalle</button>{p.estadoGestion === 'PENDIENTE_RETIRO' && !p.liquidacionId && <><button type="button" className="pp-button" disabled={enviando || !!borrador.datos.solicitud || anulandoId !== null} onClick={() => void editarPedido(p)}><Pencil size={15} />Editar</button><button type="button" className="pp-button text-red-300" disabled={enviando || !!borrador.datos.solicitud || anulandoId !== null} onClick={() => anular(p)}><Ban size={15} />Cancelar</button></>}</div></article>; })}</div>
            {!pedidosVisibles.length && !cargando && <SinDatos titulo="No hay pedidos para mostrar" descripcion="Cambia los filtros o registra tu primer pedido." accion={<button type="button" className="pp-button pp-button-primary" onClick={() => setVista('nuevo')}>Crear pedido</button>} />}
          </section>
          {vista === 'nuevo' && carrito.length > 0 && <div className="pp-summary-bar pp-summary-bar-mobile"><div><small>{carrito.length} líneas en tu pedido</small><strong>{moneda(total)}</strong></div><button type="button" className="pp-button pp-button-primary" onClick={() => document.getElementById('distribuidor-confirmar')?.scrollIntoView({behavior:'smooth',block:'center'})}>Revisar y continuar</button></div>}

        </div>

        {(detalle || cargandoDetalle) && (
          <DialogoSistema titulo={'Productos de ' + (detalle?.numero || 'pedido')} ancho="grande" onCancelar={() => setDetalle(null)} ocupado={cargandoDetalle}>
              {cargandoDetalle && <p className="py-10 text-center text-gray-500">Cargando…</p>}
              {detalle && !cargandoDetalle && (
                <div className="space-y-2">
                  {detalle.detalles.map((d) => (
                    <div key={d.id} className="rounded-lg border border-gray-800 p-3 text-sm">
                      <div className="flex justify-between text-gray-200">
                        <span>{d.cantidad}{unidadVentaDistribuidor(productos.find(p => p.id === d.productoId), d.presentacionId) || 'x'} {d.producto.nombre}{d.presentacionNombre ? ` — ${d.presentacionNombre}` : ''}</span>
                        <strong className="text-white">{moneda(Number(d.subtotal))}</strong>
                      </div>
                      <p className="text-xs text-gray-500">{moneda(Number(d.precioUnitario))} c/u</p>
                    </div>
                  ))}
                  {!!detalle.descuento && <p className="text-sm text-orange-300">Descuento al cliente: {moneda(detalle.descuento)}</p>}
                  <p className="text-sm">Total final: {moneda(Number(detalle.total))} · Comisión ({Number(detalle.comisionPorcentaje)}%): {moneda(Number(detalle.comisionMonto))}</p>
                </div>
              )}
          </DialogoSistema>
        )}
      </main>
    </AuthGuard>
  );
}
