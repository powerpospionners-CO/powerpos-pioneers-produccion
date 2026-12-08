import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';
import { AjustesService } from '../ajustes/ajustes.service';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
import { PrismaService } from '../prisma/prisma.service';
import { MovimientoMerma, resumirMermas } from '../inventario/mermas';
import { ACCION_MENU, armarKardex, precioSugerido, clasificarMenu, costoReceta, EventoKardex, leerConsumos, margen, periodo, sugerirCompra, TipoItem } from './costos.reglas';

const DIA = 86400000;
const CONCEPTOS: Record<string, string> = { ENTRADA: 'Entrada', SALIDA: 'Salida', AJUSTE: 'Ajuste de conteo' };
const hoyBogota = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
// Proveedor habitual de cada insumo o producto, por sede: { "INGREDIENTE:7": 3 }.
const CLAVE_PROVEEDORES = 'compras.proveedores';
type Habituales = { items: Record<string, number> };
const numeroFila = (n: unknown) => { const v = Number(n); return Number.isFinite(v) ? Math.round(v * 1000) / 1000 : NaN; };

// Análisis de costos e inventario: solo lectura sobre ventas, movimientos y recetas existentes.
@Injectable()
export class CostosService {
  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly ajustes?: AjustesService,
    @Optional() private readonly notificaciones?: NotificacionesService,
  ) {}

  private habituales(empresaId: number, sucursalId?: number): Promise<Habituales> {
    if (!this.ajustes || !sucursalId) return Promise.resolve({ items: {} });
    return this.ajustes.leer<Habituales>(empresaId, sucursalId, CLAVE_PROVEEDORES, { items: {} });
  }

  // Asigna (o quita con null) el proveedor habitual de un insumo o producto.
  async asignarProveedor(usuario: { id: number; empresaId: number; sucursalId: number }, body: any) {
    if (!this.ajustes) throw new BadRequestException('No disponible');
    const tipo = body?.tipo;
    const id = Number(body?.id);
    if ((tipo !== 'INGREDIENTE' && tipo !== 'PRODUCTO') || !Number.isSafeInteger(id) || id < 1) throw new BadRequestException('Elemento no válido');
    const actual = await this.habituales(usuario.empresaId, usuario.sucursalId);
    const items = { ...actual.items };
    if (body.proveedorId === null || body.proveedorId === '' || body.proveedorId === undefined) delete items[`${tipo}:${id}`];
    else {
      const proveedorId = Number(body.proveedorId);
      const p = Number.isSafeInteger(proveedorId) ? await this.prisma.proveedor.findFirst({ where: { id: proveedorId, empresaId: usuario.empresaId, activo: true }, select: { id: true } }) : null;
      if (!p) throw new NotFoundException('Ese proveedor no existe o está inactivo');
      items[`${tipo}:${id}`] = p.id;
    }
    await this.ajustes.guardar(usuario.empresaId, usuario.sucursalId, CLAVE_PROVEEDORES, { items }, usuario.id);
    return { ok: true };
  }

  // Envía por correo al proveedor el pedido que armó el administrador desde la compra sugerida.
  async enviarPedido(usuario: { id: number; empresaId: number; sucursalId: number }, body: any) {
    const proveedorId = Number(body?.proveedorId);
    const proveedor = Number.isSafeInteger(proveedorId) ? await this.prisma.proveedor.findFirst({ where: { id: proveedorId, empresaId: usuario.empresaId, activo: true } }) : null;
    if (!proveedor) throw new NotFoundException('Ese proveedor no existe o está inactivo');
    if (!proveedor.email) throw new BadRequestException('El proveedor no tiene correo. Agrégalo en Administración › Proveedores o comparte el pedido impreso.');
    const filas = Array.isArray(body?.items) ? body.items.slice(0, 200) : [];
    const lineas = filas.map((x: any) => ({ nombre: String(x?.nombre ?? '').trim().slice(0, 80), cantidad: numeroFila(x?.cantidad), unidad: String(x?.unidad ?? '').trim().slice(0, 20) }))
      .filter((x: any) => x.nombre && x.cantidad > 0 && x.cantidad < 1e7);
    if (!lineas.length) throw new BadRequestException('El pedido no tiene productos');
    const nota = typeof body?.nota === 'string' ? body.nota.trim().slice(0, 500) : '';
    const [empresa, sede] = await Promise.all([
      this.prisma.empresa.findUnique({ where: { id: usuario.empresaId }, select: { nombre: true } }),
      this.prisma.sucursal.findFirst({ where: { id: usuario.sucursalId, empresaId: usuario.empresaId }, select: { nombre: true, direccion: true, telefono: true } }).catch(() => null),
    ]);
    const enviado = await this.notificaciones?.enviarPedidoProveedor(proveedor.email, {
      empresa: empresa?.nombre || 'Tu cliente',
      sede: sede?.nombre || '',
      direccion: (sede as any)?.direccion || '',
      telefono: (sede as any)?.telefono || '',
      proveedor: proveedor.nombre,
      lineas: lineas.map((x: any) => `${x.cantidad.toLocaleString('es-CO')} ${x.unidad} · ${x.nombre}`.replace(/\s+/g, ' ')),
      nota,
    });
    if (!enviado) throw new BadRequestException('No se pudo enviar el correo. Intenta de nuevo o comparte el pedido impreso.');
    return { ok: true, correo: proveedor.email };
  }

  // Ventas válidas desde una fecha, con su consumo de inventario.
  private ventas(empresaId: number, desde: Date) {
    return this.prisma.pedido.findMany({
      where: { sucursal: { empresaId }, estado: { not: 'ANULADO' }, creadoEn: { gte: desde } },
      select: { numero: true, creadoEn: true, consumoInventario: true },
      orderBy: { creadoEn: 'asc' },
      take: 50000,
    });
  }

  async kardex(empresaId: number, tipo: unknown, id: unknown, desde: unknown, hasta: unknown) {
    if (tipo !== 'PRODUCTO' && tipo !== 'INGREDIENTE') throw new BadRequestException('Elige un producto o un insumo');
    const itemId = Number(id);
    if (!Number.isSafeInteger(itemId) || itemId < 1) throw new BadRequestException('Elemento no válido');
    const { inicio, fin } = periodo(desde, hasta);
    const item: any = tipo === 'PRODUCTO'
      ? await this.prisma.producto.findFirst({ where: { id: itemId, empresaId }, select: { id: true, nombre: true, stockActual: true, costo: true, controlaStock: true } })
      : await this.prisma.ingrediente.findFirst({ where: { id: itemId, empresaId }, select: { id: true, nombre: true, stock: true, unidad: true, costoUnitario: true } });
    if (!item) throw new NotFoundException('No encontrado');
    // Se lee hasta hoy: el saldo se reconstruye hacia atrás desde el stock actual.
    const [movimientos, ventas] = await Promise.all([
      this.prisma.movimientoInventario.findMany({
        where: { ...(tipo === 'PRODUCTO' ? { productoId: itemId } : { ingredienteId: itemId }), creadoEn: { gte: inicio } },
        include: { usuario: { select: { nombre: true } } },
        orderBy: { creadoEn: 'asc' },
        take: 20000,
      }),
      this.ventas(empresaId, inicio),
    ]);
    const eventos: EventoKardex[] = movimientos.map((m: any) => {
      const delta = Number(m.stockNuevo) - Number(m.stockAnterior);
      return {
        fecha: m.creadoEn,
        concepto: m.motivoMerma ? `Merma (${m.motivoMerma})` : CONCEPTOS[m.tipo] || m.tipo,
        referencia: m.descripcion || '',
        entrada: delta > 0 ? delta : 0,
        salida: delta < 0 ? -delta : 0,
        usuario: m.usuario?.nombre,
      };
    });
    for (const v of ventas) {
      const cantidad = leerConsumos(v.consumoInventario).filter((c) => c.tipo === tipo && c.id === itemId).reduce((s, c) => s + c.cantidad, 0);
      if (cantidad > 0) eventos.push({ fecha: v.creadoEn, concepto: 'Venta', referencia: v.numero, entrada: 0, salida: cantidad });
    }
    const stock = Number(tipo === 'PRODUCTO' ? item.stockActual : item.stock);
    const costo = Number(tipo === 'PRODUCTO' ? item.costo ?? 0 : item.costoUnitario ?? 0);
    const k = armarKardex(eventos, stock, inicio, fin);
    return {
      item: { tipo, id: item.id, nombre: item.nombre, unidad: tipo === 'PRODUCTO' ? 'und' : item.unidad, stockActual: stock, costoUnitario: costo },
      ...k,
      valorSaldoFinal: Math.round(k.saldoFinal * costo * 100) / 100,
    };
  }

  // Costo de receta, margen actual y margen real de lo vendido (costo histórico de cada venta).
  async platos(empresaId: number, dias: unknown, umbral: unknown) {
    const d = [7, 30, 90].includes(Number(dias)) ? Number(dias) : 30;
    const minimo = Number.isFinite(Number(umbral)) && Number(umbral) >= 0 && Number(umbral) <= 100 ? Number(umbral) : 30;
    const desde = new Date(Date.now() - d * DIA);
    const [productos, detalles] = await Promise.all([
      this.prisma.producto.findMany({
        where: { empresaId, activo: true, esCombo: false },
        select: { id: true, nombre: true, precio: true, costo: true, categoria: { select: { nombre: true } }, ingredientes: { select: { cantidad: true, ingrediente: { select: { nombre: true, costoUnitario: true } } } } },
        orderBy: { nombre: 'asc' },
        take: 3000,
      }),
      this.prisma.detallePedido.findMany({
        where: { pedido: { sucursal: { empresaId }, estado: { not: 'ANULADO' }, creadoEn: { gte: desde } } },
        select: { productoId: true, cantidad: true, subtotal: true, costoVentaHistorico: true },
        take: 100000,
      }),
    ]);
    const vendidos = new Map<number, { cantidad: number; ventas: number; ventasConCosto: number; costo: number; sinCosto: number }>();
    for (const x of detalles) {
      const v = vendidos.get(x.productoId) || { cantidad: 0, ventas: 0, ventasConCosto: 0, costo: 0, sinCosto: 0 };
      v.cantidad += x.cantidad;
      v.ventas += Number(x.subtotal);
      if (x.costoVentaHistorico == null) v.sinCosto += x.cantidad;
      else { v.costo += Number(x.costoVentaHistorico); v.ventasConCosto += Number(x.subtotal); }
      vendidos.set(x.productoId, v);
    }
    const filas = productos.map((p: any) => {
      const receta = costoReceta(p);
      const precio = Number(p.precio);
      const v = vendidos.get(p.id);
      const margenActual = margen(precio, receta.costo);
      return {
        id: p.id,
        nombre: p.nombre,
        categoria: p.categoria?.nombre || '',
        precio,
        costo: receta.costo,
        partes: receta.partes,
        costoIncompleto: receta.incompleto,
        margen: margenActual,
        utilidadUnidad: receta.costo === null ? null : Math.round((precio - receta.costo) * 100) / 100,
        vendidos: v?.cantidad || 0,
        ventas: Math.round((v?.ventas || 0) * 100) / 100,
        // Solo con ventas que guardaron su costo; las demás se cuentan aparte.
        margenReal: v && v.cantidad > v.sinCosto ? margen(v.ventasConCosto, v.costo) : null,
        utilidad: v && v.cantidad > v.sinCosto ? Math.round((v.ventasConCosto - v.costo) * 100) / 100 : null,
        alerta: receta.costo === null || receta.incompleto ? 'SIN_COSTO' : margenActual !== null && margenActual < minimo ? 'MARGEN_BAJO' : null,
        // Solo cuando el margen no llega al mínimo: precio para alcanzarlo.
        precioSugerido: !receta.incompleto && margenActual !== null && margenActual < minimo ? precioSugerido(receta.costo, minimo) : null,
      };
    });
    filas.sort((a, b) => b.ventas - a.ventas || a.nombre.localeCompare(b.nombre));
    const menu = clasificarMenu(filas.filter((p) => !p.costoIncompleto));
    const conClase = filas.map((p) => {
      const clase = menu.clases.get(p.id) || null;
      return { ...p, clase, accion: clase ? ACCION_MENU[clase] : null };
    });
    return { dias: d, umbral: minimo, productos: conClase, menu: { umbralPopularidad: menu.umbralPopularidad, utilidadPromedio: menu.utilidadPromedio } };
  }

  // Mermas de productos e insumos (salidas con motivo) valoradas al costo actual.
  async mermas(empresaId: number, desde: unknown, hasta: unknown) {
    const { inicio, fin } = periodo(desde, hasta);
    const movs = await this.prisma.movimientoInventario.findMany({
      where: { motivoMerma: { not: null }, creadoEn: { gte: inicio, lte: fin }, OR: [{ producto: { empresaId } }, { ingrediente: { empresaId } }] },
      select: { cantidadMovida: true, motivoMerma: true, producto: { select: { id: true, nombre: true, costo: true } }, ingrediente: { select: { id: true, nombre: true, unidad: true, costoUnitario: true } } },
      orderBy: { creadoEn: 'desc' },
      take: 20000,
    });
    return resumirMermas(movs.flatMap((m: any): MovimientoMerma[] => {
      const base = { cantidad: Number(m.cantidadMovida), motivo: m.motivoMerma as string };
      if (m.producto) return [{ ...base, tipo: 'PRODUCTO' as const, id: m.producto.id, nombre: m.producto.nombre, unidad: 'und', costoUnitario: m.producto.costo == null ? null : Number(m.producto.costo) }];
      if (m.ingrediente) return [{ ...base, tipo: 'INSUMO' as const, id: m.ingrediente.id, nombre: m.ingrediente.nombre, unidad: m.ingrediente.unidad, costoUnitario: m.ingrediente.costoUnitario == null ? null : Number(m.ingrediente.costoUnitario) }];
      return [];
    }));
  }

  // Compra sugerida según el consumo promedio de los últimos días.
  async sugerencia(empresaId: number, dias: unknown, cobertura: unknown, sucursalId?: number) {
    const d = [7, 14, 28, 56].includes(Number(dias)) ? Number(dias) : 28;
    const c = Number.isSafeInteger(Number(cobertura)) && Number(cobertura) >= 1 && Number(cobertura) <= 60 ? Number(cobertura) : 7;
    const desde = new Date(Date.now() - d * DIA);
    const [ingredientes, productos, ventas, habituales, proveedores] = await Promise.all([
      this.prisma.ingrediente.findMany({ where: { empresaId, activo: true }, select: { id: true, nombre: true, unidad: true, unidadCompra: true, factorConversion: true, stock: true, stockMinimo: true, costoUnitario: true } }),
      this.prisma.producto.findMany({ where: { empresaId, activo: true, controlaStock: true, esCombo: false }, select: { id: true, nombre: true, stockActual: true, stockMinimo: true, costo: true } }),
      this.ventas(empresaId, desde),
      this.habituales(empresaId, sucursalId),
      sucursalId ? this.prisma.proveedor.findMany({ where: { empresaId, activo: true }, select: { id: true, nombre: true, email: true, telefono: true }, orderBy: { nombre: 'asc' }, take: 500 }) : Promise.resolve([]),
    ]);
    const proveedorDe = (tipo: TipoItem, id: number) => { const p = habituales.items[`${tipo}:${id}`]; return proveedores.some((x: any) => x.id === p) ? p : null; };
    const consumo = new Map<string, number>();
    for (const v of ventas) for (const x of leerConsumos(v.consumoInventario)) consumo.set(`${x.tipo}:${x.id}`, (consumo.get(`${x.tipo}:${x.id}`) || 0) + x.cantidad);
    const fila = (tipo: TipoItem, x: any, stock: number, minimo: number, costo: number, unidad: string, compra?: { unidad: string; factor: number }) => {
      const s = sugerirCompra(stock, minimo, consumo.get(`${tipo}:${x.id}`) || 0, d, c);
      const enCompra = compra && compra.factor > 0 ? Math.ceil(s.sugerido / compra.factor) : null;
      return { tipo, id: x.id, nombre: x.nombre, unidad, stock, minimo, ...s, enUnidadCompra: enCompra, unidadCompra: compra?.unidad || null, costoEstimado: Math.round(s.sugerido * costo * 100) / 100, proveedorId: proveedorDe(tipo, x.id) };
    };
    const lista = [
      ...ingredientes.map((i: any) => fila('INGREDIENTE', i, Number(i.stock), Number(i.stockMinimo), Number(i.costoUnitario ?? 0), i.unidad, i.unidadCompra && i.factorConversion ? { unidad: i.unidadCompra, factor: Number(i.factorConversion) } : undefined)),
      ...productos.map((p: any) => fila('PRODUCTO', p, p.stockActual, p.stockMinimo, Number(p.costo ?? 0), 'und')),
    ].filter((x) => x.sugerido > 0 || (x.diasCobertura !== null && x.diasCobertura < c));
    lista.sort((a, b) => (a.diasCobertura ?? Infinity) - (b.diasCobertura ?? Infinity) || b.costoEstimado - a.costoEstimado);
    return { dias: d, cobertura: c, fecha: hoyBogota(), items: lista, proveedores, total: Math.round(lista.reduce((s, x) => s + x.costoEstimado, 0) * 100) / 100 };
  }
}
