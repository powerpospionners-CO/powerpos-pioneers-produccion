'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Barcode, Minus, Plus, Search, ShoppingBasket, Trash2 } from 'lucide-react';
import api from '@/lib/api';
import CodigoDistribuidor from '@/components/CodigoDistribuidor';
import AccesosRapidosPOS from '@/components/AccesosRapidosPOS';
import { useBorradorVenta, useCampoBorrador } from '@/lib/useBorradorVenta';
import AuthGuard from '@/components/AuthGuard';
import Navbar from '@/components/Navbar';
import CajaControl from '@/components/CajaControl';
import ClienteCredito from '@/components/ClienteCredito';
import ModalCobro, { PagoConfirmado } from '@/components/ModalCobro';
import VentasTurno from '@/components/VentasTurno';
import OperacionesVenta from '@/components/OperacionesVenta';
import PedidosDistribuidorCaja from '@/components/PedidosDistribuidorCaja';
import VentasPendientes from '@/components/VentasPendientes';
import { moneda } from '@/lib/formato';
import { useAuthStore } from '@/store/authStore';
import { encolarVentaPendiente, generarClaveVenta, listarVentasFallidas, listarVentasPendientes, quitarVentaFallida, sincronizarVentasPendientes } from '@/lib/colaOfflineVentas';
import { guardarCajaOffline, guardarCatalogoOffline, leerCajaOffline, leerCatalogoOffline } from '@/lib/cacheOfflinePos';

type Presentacion = { id: number; nombre: string; factorUnidades: number; precio: string; codigoBarras?: string | null };
type CodigoBarrasVariante = { id: number; codigoBarras: string; sabor: string; stockActual?: number };
type Producto = {
  id: number; nombre: string; precio: string; codigoBarras?: string | null;
  disponible: boolean; controlaStock: boolean; stockActual: number; stockMinimo: number; ventaGranel?: boolean; unidadGranel?: string | null;
  categoria: { id: number; nombre: string; icono?: string; parentId?: number | null };
  presentaciones?: Presentacion[]; codigosBarras?: CodigoBarrasVariante[];
};
// Una forma concreta de vender un producto: el producto tal cual, una de
// sus presentaciones (ej. "Tarro" vs "Unidad"), o su versión al granel
// (el cajero pesa la cantidad exacta, ej. gelatina o ají sueltos). Todas
// comparten el mismo `stockBase` del producto — factorUnidades es cuántas
// unidades base consume una venta de este ítem. Un producto al granel
// puede además tener presentaciones empacadas: no son excluyentes.
type ItemVendible = {
  key: string; productoId: number; presentacionId: number | null; codigoVarianteId: number | null; sabor?: string | null;
  nombre: string; precio: number; codigoBarras: string | null;
  controlaStock: boolean; factorUnidades: number; stockBase: number; porGramo: boolean; unidadGranel: string;
  categoria: { icono?: string; nombre?: string };
};
type Linea = { item: ItemVendible; cantidad: number };
// El precio y el stock de un producto al granel siempre están guardados en
// la unidad base de su familia (gramos o mililitros) — en el POS el cajero
// pesa/mide y escribe la cantidad en esa unidad base, aunque en Productos
// el admin haya elegido cargarlo en kg o L. Esto solo traduce esa elección
// a la unidad base correcta para mostrarla (ej. "ml" en vez de "g" para un
// líquido), sin convertir números.
const UNIDAD_BASE_GRANEL: Record<string, string> = { g: 'g', kg: 'g', ml: 'ml', l: 'ml' };
type Caja = { id: number; usuarioId: number; usuario?: { nombre: string }; montoInicial: string; totalVentas?: number; totalEfectivo?: number; totalEsperado?: number };

export default function RetailPOS() {
  const usuario = useAuthStore((state) => state.usuario);
  const borrador = useBorradorVenta('retail', { codigoDistribuidor: '', carrito: [] as Linea[], busqueda: '', borradorCantidad: {} as Record<string, string>, modalCobroAbierto: false, clienteCreditoId: null as number | null, descuentoInput: '', intento: null as { firma: string; clave: string } | null, cobro: null as import('@/components/ModalCobro').BorradorCobro | null });
  const [productos, setProductos] = useState<Producto[]>([]);
  const [busqueda, setBusqueda] = useCampoBorrador(borrador, 'busqueda');
  const [codigoDistribuidor, setCodigoDistribuidor] = useCampoBorrador(borrador, 'codigoDistribuidor');
  const [carrito, setCarrito] = useCampoBorrador(borrador, 'carrito');
  const [ultimoAgregado, setUltimoAgregado] = useState<{ key: string } | null>(null);
  const listaCarritoRef = useRef<HTMLDivElement>(null);
  // Mientras el cajero escribe la cantidad se guarda aquí el texto tal cual
  // (incluyendo vacío, mientras borra el número anterior para escribir uno
  // nuevo) para que el campo no "rebote" al valor viejo en cada tecla.
  const [borradorCantidad, setBorradorCantidad] = useCampoBorrador(borrador, 'borradorCantidad');
  const [caja, setCaja] = useState<Caja | null>(null);
  const intentoVenta = { get current() { return borrador.almacen.getSnapshot().datos.intento; }, set current(valor: { firma: string; clave: string } | null) { borrador.almacen.set('intento', valor); } };
  const [cobroGuardado, setCobroGuardado] = useCampoBorrador(borrador, 'cobro');
  const ultimaVentaEnviada = useRef<string | null>(null);
  const [modalCobroAbierto, setModalCobroAbierto] = useCampoBorrador(borrador, 'modalCobroAbierto');
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState('');
  const [clienteCreditoId, setClienteCreditoId] = useCampoBorrador(borrador, 'clienteCreditoId');
  const [aviso, setAviso] = useState('');
  const [ultimoRecibo, setUltimoRecibo] = useState<any>(null);
  const [cambioAMostrar, setCambioAMostrar] = useState<number | null>(null);
  // La última venta no se pudo imprimir sola (agente caído, o la impresora
  // ya no está instalada como USB en Windows). Nunca se abre la ventana de
  // impresión del navegador automáticamente — se ofrece reintentar o
  // imprimir a mano, para no sorprender al cajero con un diálogo sin
  // impresora que elegir.
  const [fallaImpresion, setFallaImpresion] = useState(false);
  const [reintentandoImpresion, setReintentandoImpresion] = useState(false);
  // Ventas guardadas en este dispositivo porque no había conexión al
  // cobrarlas. Se reintentan solas al volver la señal (evento 'online' +
  // reintento periódico, por si ese evento no dispara en algunos navegadores).
  const [pendientesSync, setPendientesSync] = useState(0);
  const [fallidasSync, setFallidasSync] = useState<ReturnType<typeof listarVentasFallidas>>([]);
  // Si el computador se reinició durante un corte de internet largo (ej. un
  // apagón de días) y no logró volver a cargar el catálogo ni la caja desde
  // el servidor, se usa el último respaldo guardado en este dispositivo
  // para que el cajero pueda seguir vendiendo — con datos que pueden estar
  // desactualizados, por eso se avisa.
  const [usandoDatosOffline, setUsandoDatosOffline] = useState(false);
  const buscarRef = useRef<HTMLInputElement>(null);
  const solicitudProductos = useRef(0);
  const cargarProductos = useCallback(async (signal?: AbortSignal) => {
    const solicitud = ++solicitudProductos.current;
    try {
      const { data } = await api.get('/productos', { signal });
      if (!signal?.aborted && solicitud === solicitudProductos.current) {
        setProductos(data);
        setUsandoDatosOffline(false);
        if (usuario?.empresaId && usuario?.sucursalId) guardarCatalogoOffline(usuario.empresaId, usuario.sucursalId, data);
      }
    } catch (e: any) {
      if (!e?.response && usuario?.empresaId && usuario?.sucursalId) {
        const catalogoGuardado = leerCatalogoOffline(usuario.empresaId, usuario.sucursalId);
        if (catalogoGuardado && !signal?.aborted && solicitud === solicitudProductos.current) {
          setProductos(catalogoGuardado);
          setUsandoDatosOffline(true);
          return;
        }
      }
      throw e;
    }
  }, [usuario]);

  const cargar = async () => {
    const [p, cajaRes] = await Promise.allSettled([
      cargarProductos(), api.get('/caja/abierta'),
    ]);
    if (cajaRes.status === 'fulfilled') {
      setCaja(cajaRes.value.data);
      if (usuario?.empresaId && usuario?.sucursalId) guardarCajaOffline(usuario.empresaId, usuario.sucursalId, cajaRes.value.data);
    } else if (!cajaRes.reason?.response && usuario?.empresaId && usuario?.sucursalId) {
      setCaja(leerCajaOffline(usuario.empresaId, usuario.sucursalId));
    } else {
      setCaja(null);
    }
    if (p.status === 'rejected') setError('No se pudo cargar el catálogo de productos.');
  };

  useEffect(() => { void cargar(); }, []);

  // Las existencias se refrescan solas cada 15s (y al volver a la pestaña),
  // porque otra caja puede vender el mismo producto mientras esta pantalla
  // está abierta.
  useEffect(() => {
    let pendiente = false;
    const controller = new AbortController();
    const actualizar = async () => {
      if (document.visibilityState !== 'visible' || pendiente) return;
      pendiente = true;
      try { await cargarProductos(controller.signal); }
      catch { /* Se conservan las existencias anteriores y se reintenta en el siguiente ciclo. */ }
      finally { pendiente = false; }
    };
    const intervalo = window.setInterval(actualizar, 15000);
    window.addEventListener('focus', actualizar);
    window.addEventListener('online', actualizar);
    document.addEventListener('visibilitychange', actualizar);
    return () => {
      controller.abort();
      window.clearInterval(intervalo);
      window.removeEventListener('focus', actualizar);
      window.removeEventListener('online', actualizar);
      document.removeEventListener('visibilitychange', actualizar);
    };
  }, [cargarProductos]);

  const refrescarContadoresSync = useCallback(() => {
    if (!usuario?.empresaId || !usuario?.sucursalId) return;
    try {
      setPendientesSync(listarVentasPendientes(usuario.empresaId, usuario.sucursalId).length);
      setFallidasSync(listarVentasFallidas(usuario.empresaId, usuario.sucursalId));
    } catch (error) {
      setError(error instanceof Error ? error.message : 'No se puede leer el respaldo de ventas.');
    }
  }, [usuario]);

  // Reintenta las ventas guardadas offline al volver la conexión. También
  // reintenta cada 20s por si el evento 'online' no dispara (pasa en
  // algunos navegadores/redes), y una vez al montar por si ya había
  // ventas pendientes de una sesión anterior.
  useEffect(() => {
    if (!usuario?.empresaId || !usuario?.sucursalId) return;
    const empresaId = usuario.empresaId;
    const sucursalId = usuario.sucursalId;
    let sincronizando = false;
    const sincronizar = async () => {
      if (sincronizando) return;
      sincronizando = true;
      try {
        const { sincronizadas } = await sincronizarVentasPendientes(empresaId, sucursalId);
        if (sincronizadas > 0) {
          setAviso(`${sincronizadas} venta(s) guardada(s) sin conexión ya se sincronizaron.`);
          void cargarProductos();
        }
      } catch {
        setError('No se pudo actualizar el respaldo de ventas pendientes. Revisa el almacenamiento de este equipo.');
      } finally {
        sincronizando = false;
        refrescarContadoresSync();
      }
    };
    refrescarContadoresSync();
    void sincronizar();
    const intervalo = window.setInterval(sincronizar, 20000);
    window.addEventListener('online', sincronizar);
    return () => { window.clearInterval(intervalo); window.removeEventListener('online', sincronizar); };
  }, [usuario?.empresaId, usuario?.sucursalId, cargarProductos, refrescarContadoresSync]);

  // Cada producto se convierte en uno o varios ítems vendibles: si vende al
  // granel se agrega un ítem "al granel" (precio por gramo, cantidad =
  // gramos pesados); si tiene presentaciones empacadas, cada una es su
  // propio ítem; y salvo que venda al granel, también se agrega la unidad
  // base (factor 1) — así un producto con presentaciones se puede vender
  // tanto suelto como empacado. Todos comparten el mismo stockBase.
  const itemsVendibles = useMemo<ItemVendible[]>(() => productos.filter((producto) => producto.disponible).flatMap((producto): ItemVendible[] => {
    const items: ItemVendible[] = [];
    const tienePresentaciones = producto.presentaciones && producto.presentaciones.length > 0;

    if (producto.ventaGranel) {
      items.push({
        key: `${producto.id}:granel`,
        productoId: producto.id,
        presentacionId: null,
        codigoVarianteId: null,
        nombre: tienePresentaciones ? `${producto.nombre} (al granel)` : producto.nombre,
        precio: Number(producto.precio),
        codigoBarras: producto.codigoBarras || null,
        controlaStock: producto.controlaStock,
        factorUnidades: 1,
        stockBase: producto.stockActual,
        porGramo: true,
        unidadGranel: UNIDAD_BASE_GRANEL[producto.unidadGranel || 'g'] || 'g',
        categoria: producto.categoria,
      });
    }

    if (tienePresentaciones) {
      items.push(...producto.presentaciones!.map((p) => ({
        key: `${producto.id}:${p.id}`,
        productoId: producto.id,
        presentacionId: p.id,
        codigoVarianteId: null,
        nombre: `${producto.nombre} — ${p.nombre}`,
        precio: Number(p.precio),
        codigoBarras: p.codigoBarras || null,
        controlaStock: producto.controlaStock,
        factorUnidades: p.factorUnidades,
        stockBase: producto.stockActual,
        porGramo: false,
        unidadGranel: 'g',
        categoria: producto.categoria,
      })));
    }

    // Un producto con presentaciones (ej. "Paquete x18") también se puede
    // seguir vendiendo suelto por unidad — las presentaciones son variantes
    // adicionales, no reemplazan la venta de la unidad base. Eso no aplica a
    // los que se venden al granel, porque ahí el precio es por gramo, no por
    // unidad completa.
    if (!producto.ventaGranel) {
      const tieneSaldosPorReferencia = (producto.codigosBarras || []).some((variante) => Number.isSafeInteger(variante.stockActual));
      const itemBase: ItemVendible = {
        key: `${producto.id}`,
        productoId: producto.id,
        presentacionId: null,
        codigoVarianteId: null,
        nombre: tienePresentaciones ? `${producto.nombre} (unidad)` : producto.nombre,
        precio: Number(producto.precio),
        codigoBarras: producto.codigoBarras || null,
        controlaStock: producto.controlaStock,
        factorUnidades: 1,
        stockBase: producto.stockActual,
        porGramo: false,
        unidadGranel: 'g',
        categoria: producto.categoria,
      };
      if (!tieneSaldosPorReferencia) items.push(itemBase);
      if (!producto.ventaGranel) {
        for (const variante of producto.codigosBarras || []) {
          items.push({
            ...itemBase,
            key: `${producto.id}:codigo:${variante.id}`,
            nombre: `${producto.nombre} — ${variante.sabor}`,
            codigoBarras: variante.codigoBarras,
            codigoVarianteId: variante.id,
            sabor: variante.sabor,
            stockBase: Math.max(0, Number(variante.stockActual ?? 0)),
          });
        }
      }
    }

    return items;
  }), [productos]);

  // Con menos existencias base que las que necesita esta presentación, no
  // debe encontrarse ni por nombre ni por código hasta reponer stock.
  const conStock = useMemo(() => itemsVendibles.filter((item) => !(item.controlaStock && item.stockBase < item.factorUnidades)), [itemsVendibles]);

  const termino = busqueda.trim().toLocaleLowerCase('es-CO');
  const ultimaLinea = carrito.find(linea => linea.item.key === ultimoAgregado?.key);
  useEffect(() => {
    if (ultimoAgregado && !termino) listaCarritoRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [ultimoAgregado, termino]);
  const visible = useMemo(() => {
    if (!termino) return conStock;
    return conStock.filter((item) =>
      item.nombre.toLocaleLowerCase('es-CO').includes(termino) || item.codigoBarras?.toLocaleLowerCase('es-CO').includes(termino),
    );
  }, [conStock, termino]);

  // Unidades base del mismo producto ya reservadas en el carrito, sumando
  // todas sus presentaciones (ej. si ya hay 2 unidades sueltas en el
  // carrito, un tarro de 50 debe validarse contra esas 2 ya comprometidas).
  const unidadesBaseEnCarrito = (item: ItemVendible) => item.codigoVarianteId
    ? carrito.filter((l) => l.item.codigoVarianteId === item.codigoVarianteId).reduce((s, l) => s + l.cantidad * l.item.factorUnidades, 0)
    : carrito.filter((l) => l.item.productoId === item.productoId).reduce((s, l) => s + l.cantidad * l.item.factorUnidades, 0);

  const agregar = (item: ItemVendible) => {
    setError('');
    // Se revalida contra el estado más reciente de `productos` (que se
    // refresca solo cada 15s) por si otra caja vendió justo antes de este clic.
    const productoActual = productos.find((p) => p.id === item.productoId);
    if (!productoActual?.disponible) { setError(`${item.nombre} no está disponible.`); return; }
    if (item.controlaStock && unidadesBaseEnCarrito(item) + item.factorUnidades > item.stockBase) {
      setError(`No hay más existencias de ${item.nombre}.`);
      return;
    }
    setCarrito((actual) => {
      const existente = actual.find((linea) => linea.item.key === item.key);
      return existente
        ? actual.map((linea) => linea.item.key === item.key ? { ...linea, cantidad: linea.cantidad + 1 } : linea)
        : [...actual, { item, cantidad: 1 }];
    });
    setBusqueda('');
    setUltimoAgregado({ key: item.key });
    buscarRef.current?.focus();
  };
  const cambiarCantidad = (item: ItemVendible, cambio: number) => {
    if (cambio > 0) { agregar(item); return; }
    setCarrito((actual) => actual.map((linea) => linea.item.key === item.key ? { ...linea, cantidad: linea.cantidad - 1 } : linea).filter((linea) => linea.cantidad > 0));
  };
  // Permite digitar la cantidad directamente (ej. venden 500 unidades) en
  // vez de dar clic al + esa cantidad de veces.
  const establecerCantidad = (item: ItemVendible, valor: string) => {
    const cantidad = Math.floor(Number(valor));
    if (!Number.isFinite(cantidad) || cantidad < 1) return;
    const productoActual = productos.find((p) => p.id === item.productoId);
    if (item.controlaStock && productoActual) {
      const otrasLineas = item.codigoVarianteId
        ? carrito.filter((l) => l.item.codigoVarianteId === item.codigoVarianteId && l.item.key !== item.key).reduce((s, l) => s + l.cantidad * l.item.factorUnidades, 0)
        : carrito.filter((l) => l.item.productoId === item.productoId && l.item.key !== item.key).reduce((s, l) => s + l.cantidad * l.item.factorUnidades, 0);
      const maxCantidad = Math.floor((item.stockBase - otrasLineas) / item.factorUnidades);
      if (cantidad > maxCantidad) {
        setError(`Solo hay ${Math.max(0, maxCantidad)} disponibles de ${item.nombre}.`);
        setCarrito((actual) => actual.map((linea) => linea.item.key === item.key ? { ...linea, cantidad: Math.max(1, maxCantidad) } : linea));
        return;
      }
    }
    setError('');
    setCarrito((actual) => actual.map((linea) => linea.item.key === item.key ? { ...linea, cantidad } : linea));
  };
  const escanear = (event: React.FormEvent) => {
    event.preventDefault();
    const codigo = busqueda.trim();
    const exacto = itemsVendibles.find((item) => item.codigoBarras === codigo);
    if (exacto) agregar(exacto);
    else if (codigo) setError('No se encontró un producto con ese código. Puedes buscarlo por nombre.');
  };

  const subtotal = carrito.reduce((suma, linea) => suma + linea.item.precio * linea.cantidad, 0);
  // Enchila Market Pereira negocia el descuento como un monto fijo en pesos
  // (ej. "le descuento $15.000"); el resto de empresas lo maneja por
  // porcentaje sobre el subtotal — el backend siempre recibe el resultado
  // ya convertido a pesos, así que no necesita saber cuál de los dos se usó.
  const esEnchilaMarket = usuario?.empresaId === 2;
  const [descuentoInput, setDescuentoInput] = useCampoBorrador(borrador, 'descuentoInput');
  const descuento = esEnchilaMarket
    ? Math.round(Math.min(subtotal, Math.max(0, Number(descuentoInput) || 0)) * 100) / 100
    : Math.round(subtotal * (Math.min(100, Math.max(0, Number(descuentoInput) || 0)) / 100) * 100) / 100;
  const total = subtotal - descuento;
  const cajaDeOtro = !!caja && !!usuario && caja.usuarioId !== usuario.id && !['ADMIN_EMPRESA', 'GERENTE'].includes(usuario.rol);
  const vender = async (pago: PagoConfirmado) => {
    if (!carrito.length || !caja || cajaDeOtro || procesando) return;
    setProcesando(true); setError(''); setAviso('');
    const payload = {
      sucursalId: usuario?.sucursalId,
      codigoDistribuidor: codigoDistribuidor.trim() || undefined,
      metodoPago: pago.metodoPago,
      pagos: pago.pagos,
      ...(pago.tarjetaRegalo ? { tarjetaRegalo: pago.tarjetaRegalo } : {}),
      clienteId: clienteCreditoId,
      condicionPago: pago.condicionPago,
      vencimientoCredito: pago.vencimientoCredito,
      items: carrito.map(({ item, cantidad }) => ({ productoId: item.productoId, presentacionId: item.presentacionId, codigoVarianteId: item.codigoVarianteId, cantidad })),
      descuento,
      cambio: pago.cambio,
      claveIdempotencia: generarClaveVenta(),
    };
    const firma = JSON.stringify({ ...payload, claveIdempotencia: undefined });
    if (intentoVenta.current && intentoVenta.current.firma !== firma) {
      setError('Hay una venta pendiente de confirmar. Reintenta con los mismos datos antes de cambiarla.'); setProcesando(false); return;
    }
    try {
      intentoVenta.current ??= { firma, clave: payload.claveIdempotencia };
      payload.claveIdempotencia = intentoVenta.current.clave;
      if (borrador.almacen.getSnapshot().error) { setError(borrador.almacen.getSnapshot().error); return; }
      const { data } = await api.post('/pedidos', payload);
      borrador.almacen.reiniciar();
      ultimaVentaEnviada.current = data.numero;
      const tokenVenta = useAuthStore.getState().token;
      const sigueVigente = () => ultimaVentaEnviada.current === data.numero && useAuthStore.getState().token === tokenVenta;
      // Abrir antes de refrescar el catálogo y de esperar al recibo.
      setCodigoDistribuidor('');
      if (pago.metodoPago === 'EFECTIVO' || pago.pagos.some((p) => p.metodoPago === 'EFECTIVO')) void api.post('/impresion/abrir-cajon').catch(() => undefined);
      setCarrito([]);
      setDescuentoInput('');
      setClienteCreditoId(null);
      setUltimoRecibo(data);
      setModalCobroAbierto(false);
      setFallaImpresion(false);
      void cargar().catch(() => setAviso('Venta guardada. No se pudo actualizar el catálogo; recarga antes de la siguiente venta.'));
      void (async () => { try {
        const impresion = await api.post('/impresion/ticket', data);
        if (!sigueVigente()) return;
        if (!impresion.data?.impreso) {
          // No se abre la ventana del navegador sola: si la impresora ya no
          // está instalada como USB en Windows (ej. ahora es de red), ese
          // diálogo no tiene a quién imprimirle y solo confunde al cajero.
          // Se avisa y se deja reintentar o imprimir a mano, a su criterio.
          setFallaImpresion(true);
          setAviso(`Venta ${data.numero} registrada, pero no se pudo imprimir automáticamente.`);
        } else {
          setAviso(`Venta ${data.numero} registrada · ${moneda(Number(data.total))}`);
        }
      } catch {
        if (!sigueVigente()) return;
        setFallaImpresion(true);
        setAviso(`Venta ${data.numero} registrada, pero no se pudo conectar para imprimir.`);
      } })();
      if (pago.cambio > 0) setCambioAMostrar(pago.cambio);
    } catch (e: any) {
      if (!e?.response && usuario?.empresaId && usuario?.sucursalId) {
        // Sin respuesta del servidor: es un corte de conexión, no un rechazo
        // real de la venta (stock, caja cerrada, etc.). Se guarda para
        // reintentar sola y se cierra el cobro como si hubiera salido bien,
        // porque para el cajero la venta ya ocurrió — el cliente ya se fue.
        try {
          encolarVentaPendiente(usuario.empresaId, usuario.sucursalId, payload.claveIdempotencia, payload);
          borrador.almacen.reiniciar();
        } catch {
          setError('No se pudo guardar la venta en este equipo. Conserva los datos del cobro y verifica si llegó al servidor antes de repetirla.');
          return;
        }
        refrescarContadoresSync();
        setCarrito([]);
        setDescuentoInput('');
        setModalCobroAbierto(false);
        setAviso('Sin conexión: la venta quedó guardada en este equipo y se enviará sola cuando vuelva la señal.');
        if (pago.cambio > 0) setCambioAMostrar(pago.cambio);
      } else {
        if (e?.response?.status >= 400 && e?.response?.status < 500) intentoVenta.current = null;
        setError(e?.response?.data?.message || 'No se pudo confirmar la venta. Reintenta con los mismos datos.');
      }
    } finally { setProcesando(false); buscarRef.current?.focus(); }
  };

  const reintentarImpresion = async () => {
    if (!ultimoRecibo || reintentandoImpresion) return;
    setReintentandoImpresion(true);
    try {
      const impresion = await api.post('/impresion/ticket', ultimoRecibo);
      if (impresion.data?.impreso) {
        setFallaImpresion(false);
        setAviso(`Venta ${ultimoRecibo.numero} impresa correctamente.`);
      } else {
        setAviso('Sigue sin poder imprimir sola. Puedes intentarlo de nuevo en un momento, o imprimir desde el navegador.');
      }
    } catch {
      setAviso('No se pudo conectar para reintentar la impresión.');
    } finally {
      setReintentandoImpresion(false);
    }
  };

  const imprimirRecibo = (recibo?: any) => {
    const pedido = recibo || ultimoRecibo;
    if (!pedido) return;
    const ventana = window.open('', '_blank', 'width=420,height=700');
    if (!ventana) { setError('El navegador bloqueó la ventana del recibo. Permite ventanas emergentes para imprimir.'); return; }
    const pagos = pedido.metodoPago === 'CREDITO'
      ? ['VENTA A CREDITO', ...(pedido.abonosCredito || []).map((p:any)=>`ABONO ${p.metodoPago}  ${moneda(Number(p.monto))}`), `SALDO PENDIENTE  ${moneda(Number(pedido.cuentaCredito?.saldo ?? pedido.total))}`]
      : Array.isArray(pedido.pagos) && pedido.pagos.length > 1
      ? pedido.pagos.map((p: any) => `PAGO ${p.metodoPago}  ${moneda(Number(p.monto))}`)
      : [pedido.metodoPago === 'CREDITO' ? 'A CREDITO - PENDIENTE DE COBRO' : `PAGO  ${pedido.metodoPago}`];
    const lineas = [usuario?.empresa || 'PowerPOS', `VENTA ${pedido.numero}`, new Date().toLocaleString('es-CO'),
      ...(pedido.cliente?.nombre ? [`CLIENTE: ${pedido.cliente.nombre}`] : []),
      '--------------------------------',
      ...(pedido.detalles || []).map((d: any) => `${d.cantidad} × ${d.producto?.nombre || 'Producto'}${d.varianteSabor ? ` — ${d.varianteSabor}` : ''}${d.presentacionNombre ? ` (${d.presentacionNombre})` : ''}   ${moneda(Number(d.subtotal))}`),
      '--------------------------------', `TOTAL  ${moneda(Number(pedido.total))}`,
      ...(Array.isArray(pedido.desgloseIva) ? pedido.desgloseIva.flatMap((t: any) => [`BASE ${t.nombre.toUpperCase()}  ${moneda(Number(t.base))}`, ...(Number(t.iva) > 0 ? [`${t.nombre.toUpperCase()}  ${moneda(Number(t.iva))}`] : [])]) : []),
      ...pagos, 'Gracias por su compra'];
    const pre = ventana.document.createElement('pre');
    pre.style.cssText = 'font:14px/1.5 monospace;white-space:pre-wrap;padding:20px;';
    pre.textContent = lineas.join('\n');
    ventana.document.body.appendChild(pre);
    ventana.print();
  };

  const titulo = usuario?.tipoNegocio === 'SUPERMERCADO' ? 'Caja de supermercado' : usuario?.tipoNegocio === 'TIENDA' ? 'Caja de tienda' : 'Punto de venta comercial';
  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || modalCobroAbierto || cambioAMostrar !== null || document.querySelector('dialog[open], [role="dialog"]')) return;
      if (e.key === 'F2') { e.preventDefault(); buscarRef.current?.focus(); buscarRef.current?.select(); }
      if (e.key === 'F4' && carrito.length && caja && !cajaDeOtro && !procesando) { e.preventDefault(); setModalCobroAbierto(true); }
    };
    window.addEventListener('keydown', atajo);
    return () => window.removeEventListener('keydown', atajo);
  }, [modalCobroAbierto, cambioAMostrar, carrito.length, caja, cajaDeOtro, procesando, setModalCobroAbierto]);
  return <AuthGuard><main className="pp-retail min-h-screen bg-gray-950 text-white"><Navbar />
    <div className="pp-retail-caja"><CajaControl caja={caja} cajaBloqueadaPorUsuario={cajaDeOtro} onCambio={cargar} /></div>
    {cajaDeOtro && <div className="border-b border-red-500/30 bg-red-500/10 px-4 py-3 text-center text-sm font-medium text-red-200">Caja asignada a {caja?.usuario?.nombre || 'otro cajero'}. Solo esa persona o un administrador puede vender.</div>}
    <div className="pp-retail-content mx-auto max-w-[1600px] px-4 py-6">
      <div className="pp-retail-heading mb-5 flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-xs font-bold uppercase tracking-[.2em] text-orange-500">Venta rápida</p><h1 className="mt-1 text-3xl font-bold">{titulo}</h1><p className="mt-1 text-sm text-gray-400">Escanea el código de barras para agregar de una, o escribe el nombre y selecciona el producto.</p></div>
      </div>
      {borrador.error && <div role="alert" className="mb-4 rounded-xl bg-red-950 p-3 text-red-200">{borrador.error}</div>}
      {borrador.recuperado && carrito.length > 0 && <p role="status" className="mb-4 text-green-300">Venta en preparación recuperada. Puedes continuar donde quedaste.</p>}
      {error && <div role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-red-300">{error}</div>}
      {usandoDatosOffline && (
        <div role="status" className="mb-4 rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3 text-yellow-300">
          Sin conexión: mostrando el catálogo y la caja guardados en este equipo desde la última vez que hubo señal — los precios y existencias pueden estar desactualizados. Las ventas se guardan y se sincronizan solas cuando vuelva internet.
        </div>
      )}
      {aviso && (
        <div role="status" className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 ${fallaImpresion ? 'border-yellow-500/30 bg-yellow-500/10 text-yellow-300' : 'border-green-500/30 bg-green-500/10 text-green-400'}`}>
          <span>{aviso}</span>
          <span className="flex flex-wrap gap-2">
            {fallaImpresion && <button type="button" disabled={reintentandoImpresion} onClick={reintentarImpresion} className="rounded-lg border border-yellow-500/40 px-3 py-1 text-sm disabled:opacity-50">{reintentandoImpresion ? 'Reintentando…' : 'Reintentar impresión'}</button>}
            {ultimoRecibo && <button type="button" onClick={() => imprimirRecibo()} className="rounded-lg border border-gray-600 px-3 py-1 text-sm">Imprimir desde el navegador</button>}
          </span>
        </div>
      )}
      {pendientesSync > 0 && <div role="status" className="mb-4 rounded-xl border border-yellow-500/30 bg-yellow-500/10 p-3 text-sm text-yellow-300">📡 {pendientesSync} venta(s) sin conexión, esperando para sincronizar. No cierres esta pestaña.</div>}
      {fallidasSync.length > 0 && (
        <div role="alert" className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
          <p className="font-semibold">{fallidasSync.length} venta(s) guardada(s) sin conexión no se pudieron confirmar al sincronizar:</p>
          <ul className="mt-1 space-y-1">
            {fallidasSync.map((v) => (
              <li key={v.clave} className="flex items-center justify-between gap-2">
                <span>{v.motivo}</span>
                <button type="button" onClick={() => { if (usuario?.empresaId && usuario?.sucursalId) { quitarVentaFallida(usuario.empresaId, usuario.sucursalId, v.clave); refrescarContadoresSync(); } }} className="shrink-0 rounded border border-red-500/40 px-2 py-0.5 text-xs">Descartar</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="pp-retail-grid grid gap-5 lg:grid-cols-[minmax(0,1fr)_390px]">
        <div className="pp-retail-orders"><PedidosDistribuidorCaja onCambio={()=>{void cargar();}} /></div>
        <div className="pp-retail-pending"><VentasPendientes
          clave={usuario ? `pos-pendientes:comercio:${usuario.empresaId}:${usuario.sucursalId}:${usuario.id}` : null}
          datos={{ carrito, clienteCreditoId, descuentoInput }} total={total} vacia={!carrito.length} bloqueado={procesando || !!borrador.datos.intento || !caja || cajaDeOtro}
          onGuardar={() => { borrador.almacen.reiniciar(); setAviso('Venta guardada. Ya puedes atender a otro cliente.'); buscarRef.current?.focus(); }}
          onRestaurar={(venta) => { borrador.almacen.reiniciar(); setCarrito(venta.carrito); setClienteCreditoId(venta.clienteCreditoId ?? null); setDescuentoInput(venta.descuentoInput ?? ''); setError(''); setAviso('Venta recuperada. Revisa los productos y pulsa Cobrar.'); }}
        /></div>
        <section className="pp-retail-products min-w-0 rounded-2xl border border-gray-800 bg-gray-900 p-4">
          <AccesosRapidosPOS items={conStock} agregar={agregar} buscar={setBusqueda} bloqueado={!caja || cajaDeOtro || procesando} />
          <form onSubmit={escanear} className="mb-4 flex items-center gap-3 rounded-xl border border-gray-700 bg-gray-800 px-4 py-3"><Barcode className="text-orange-500" size={23} /><input ref={buscarRef} value={busqueda} onChange={(e) => { setBusqueda(e.target.value); setError(''); }} placeholder="Código de barras o nombre del producto" aria-label="Código de barras o nombre del producto" className="min-w-0 flex-1 bg-transparent text-white outline-none" /><button type="submit" aria-label="Buscar código" className="text-gray-400 hover:text-orange-500"><Search size={20} /></button></form>
          {ultimaLinea && <div role="status" aria-live="polite" aria-atomic="true" className="mb-3 rounded-lg border border-orange-500/40 bg-orange-500/10 px-3 py-2 text-sm text-orange-200">
            Último agregado: <strong>{ultimaLinea.item.nombre}</strong> · Cantidad en la venta: <strong>{ultimaLinea.cantidad}{ultimaLinea.item.porGramo ? ` ${ultimaLinea.item.unidadGranel}` : ''}</strong> · {moneda(ultimaLinea.item.precio * ultimaLinea.cantidad)}
          </div>}
          {termino ? (
            <div className="max-h-[68vh] space-y-2 overflow-y-auto pr-1">
              {visible.map((item) => (
                <button
                  key={item.key}
                  disabled={!caja || cajaDeOtro}
                  onClick={() => agregar(item)}
                  className="flex w-full items-center gap-3 rounded-xl border border-gray-800 bg-gray-950 p-3 text-left transition hover:border-orange-500/60 disabled:opacity-50"
                >
                  <div className="text-2xl">{item.categoria?.icono || '📦'}</div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold text-white">{item.nombre}</div>
                    <div className="text-xs text-gray-500">{item.codigoBarras || item.categoria?.nombre}{item.controlaStock ? ` · Existencias: ${Math.floor(item.stockBase / item.factorUnidades)}${item.porGramo ? ` ${item.unidadGranel}` : ''}` : ''}</div>
                  </div>
                  <div className="font-bold text-orange-500">{moneda(item.precio)}{item.porGramo ? `/${item.unidadGranel}` : ''}</div>
                </button>
              ))}
              {!visible.length && <div className="py-14 text-center text-gray-400">No hay productos con existencias que coincidan.</div>}
            </div>
          ) : (
            <div ref={listaCarritoRef} className="max-h-[68vh] space-y-3 overflow-y-auto pr-1">
              {carrito.length === 0 && <p className="py-16 text-center text-sm text-gray-500">Escanea un código de barras o busca un producto por nombre para comenzar la venta.</p>}
              {[...carrito].reverse().sort((a, b) => Number(b.item.key === ultimoAgregado?.key) - Number(a.item.key === ultimoAgregado?.key)).map(({ item, cantidad }) => (
                <div key={item.key} className={`rounded-xl bg-gray-800 p-3 ${item.key === ultimoAgregado?.key ? 'ring-2 ring-orange-500' : ''}`}>
                  <div className="flex justify-between gap-3">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-white">{item.nombre}</div>
                      <div className="text-xs text-gray-400">{moneda(item.precio)} {item.porGramo ? `por ${item.unidadGranel === 'ml' ? 'mililitro' : 'gramo'}` : 'por unidad'}</div>
                    </div>
                    <button aria-label={`Quitar ${item.nombre}`} onClick={() => setCarrito((actual) => actual.filter((linea) => linea.item.key !== item.key))} className="shrink-0 text-gray-400 hover:text-red-400"><Trash2 size={16} /></button>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <button aria-label={`Reducir ${item.nombre}`} onClick={() => cambiarCantidad(item, -1)} className="rounded bg-gray-700 p-1"><Minus size={15} /></button>
                      <input
                        aria-label={`Cantidad de ${item.nombre}`}
                        type="number"
                        min={1}
                        value={borradorCantidad[item.key] ?? String(cantidad)}
                        onChange={(e) => {
                          const valor = e.target.value;
                          setBorradorCantidad((actual) => ({ ...actual, [item.key]: valor }));
                          if (valor !== '') establecerCantidad(item, valor);
                        }}
                        onBlur={() => setBorradorCantidad((actual) => { const { [item.key]: _quitado, ...resto } = actual; return resto; })}
                        onFocus={(e) => e.target.select()}
                        className="w-14 rounded bg-gray-900 border border-gray-700 py-1 text-center text-white [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      {item.porGramo && <span className="text-xs text-gray-400">{item.unidadGranel}</span>}
                      <button aria-label={`Aumentar ${item.nombre}`} onClick={() => cambiarCantidad(item, 1)} className="rounded bg-gray-700 p-1"><Plus size={15} /></button>
                    </div>
                    <strong>{moneda(item.precio * cantidad)}</strong>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
        <aside className="pp-retail-checkout flex h-fit flex-col rounded-2xl border border-gray-800 bg-gray-900 p-4 lg:sticky lg:top-4">
          <div className="flex items-center justify-between border-b border-gray-800 pb-4"><div className="flex items-center gap-2"><ShoppingBasket className="text-orange-500" size={21} /><h2 className="text-lg font-bold">Venta actual</h2></div><span className="text-sm text-gray-400">{carrito.reduce((s,l) => s+l.cantidad, 0)} artículos</span></div>
          <div className="mt-4 space-y-4">
              <details className="pp-retail-option"><summary>Descuento {descuento > 0 ? `· −${moneda(descuento)}` : 'opcional'}</summary><div className="space-y-2 rounded-xl border border-gray-800 p-3">
                <label className="flex items-center justify-between gap-3 text-sm text-gray-300">
                  Descuento manual {esEnchilaMarket ? '($)' : '(%)'}
                  <input
                    type="number" min={0} max={esEnchilaMarket ? subtotal : 100} step={esEnchilaMarket ? 1 : 0.01}
                    disabled={!carrito.length || procesando || !!borrador.datos.intento}
                    value={descuentoInput}
                    onChange={(e) => setDescuentoInput(e.target.value)}
                    placeholder="0"
                    className="w-28 rounded-lg border border-gray-700 bg-gray-900 px-2 py-1.5 text-right text-white disabled:opacity-50"
                  />
                </label>
                <p className="text-xs text-gray-400">{!carrito.length ? 'Agrega productos para aplicar un descuento.' : esEnchilaMarket ? 'Escribe el valor en pesos; por ejemplo, 5000 descuenta $5.000 del total.' : 'Escribe el porcentaje que se descontará del total.'}</p>
                {descuento > 0 && (
                  <div className="flex items-center justify-between text-sm text-gray-400">
                    <span>Subtotal</span><span>{moneda(subtotal)}</span>
                  </div>
                )}
                {descuento > 0 && (
                  <div className="flex items-center justify-between text-sm text-red-400">
                    <span>Descuento</span><span>-{moneda(descuento)}</span>
                  </div>
                )}
              </div></details>
            <details className="pp-retail-option" open={clienteCreditoId ? true : undefined}><summary>{clienteCreditoId ? 'Cliente seleccionado · revisar datos' : 'Cliente · venta de contado'}</summary><ClienteCredito id={clienteCreditoId} onChange={setClienteCreditoId} /></details>
            <details className="pp-retail-option"><summary>Referido de distribuidor {codigoDistribuidor ? `· ${codigoDistribuidor}` : '(opcional)'}</summary><CodigoDistribuidor valor={codigoDistribuidor} onChange={setCodigoDistribuidor} disabled={procesando} /></details>
            <div className="pp-retail-payment"><div className="flex items-center justify-between text-xl font-bold"><span>Total</span><span className="text-orange-500">{moneda(total)}</span></div>
            <button disabled={!carrito.length || !caja || cajaDeOtro || procesando} onClick={() => setModalCobroAbierto(true)} className="w-full rounded-xl bg-orange-500 py-3 font-bold text-white hover:bg-orange-600 disabled:opacity-50">Cobrar</button>
            </div>
          </div>
        </aside>
      </div>
    </div>
    <OperacionesVenta onCambio={()=>{ void cargar(); }} />
    <VentasTurno cajaId={caja?.id ?? null} sucursalId={usuario?.sucursalId} puedeGestionar={!cajaDeOtro} />
    {modalCobroAbierto && (
      <ModalCobro borradorInicial={cobroGuardado} onBorradorChange={setCobroGuardado} permitirCredito={!!clienteCreditoId} permitirTarjetaRegalo total={total} procesando={procesando} onConfirmar={vender} textoCancelar="Volver a productos" onCancelar={() => setModalCobroAbierto(false)} />
    )}
    {cambioAMostrar !== null && (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
        <div role="alertdialog" aria-modal="true" aria-label="Cambio a devolver" className="w-full max-w-sm rounded-2xl border border-green-500/30 bg-gray-900 p-6 text-center shadow-2xl">
          <p className="text-sm uppercase tracking-widest text-gray-400">Devuelve al cliente</p>
          <p className="mt-2 text-5xl font-bold tabular-nums text-green-400">{moneda(cambioAMostrar)}</p>
          <button type="button" autoFocus onClick={() => { setCambioAMostrar(null); buscarRef.current?.focus(); }} className="mt-6 w-full rounded-xl bg-orange-500 py-3 font-bold text-white hover:bg-orange-600">Listo</button>
        </div>
      </div>
    )}
  </main></AuthGuard>;
}
