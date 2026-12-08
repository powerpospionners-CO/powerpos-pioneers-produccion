import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { clientesInactivos, CompraSede, diasInactivo } from './clientes-inactivos';
import { alertasControl, ControlUsuario, diaBogota, horaBogota, nuevoControl, rango, semanaAntes, variacion } from './dueno.reglas';
import { fechaBogota, historia, pronosticar, productosEsperados, sumarDias } from './pronostico';
import { avanceMeta, diasDelMes, limpiarMetas, mesMeta, type MetasMes } from './metas';
import { alertasExtra, extraSede, type ExtraSede } from './resumen-extra';
import { ENTIDAD_TIEMPO_COCINA, resumirTiempos, type TiempoListo } from './tiempos-cocina';

type Actor = { id: number; rol: string; empresaId: number; sucursalId: number };
type Sede = { sucursalId: number; nombre: string; db: any };
const dinero = (n: unknown) => Math.round(Number(n ?? 0) * 100) / 100;

// Vista del dueño: lee cada sede de la empresa (con aislamiento, su propia base). Solo lectura.
@Injectable()
export class DuenoService {
  private readonly logger = new Logger(DuenoService.name);
  constructor(private readonly prisma: PrismaService) {}

  // El administrador ve todas las sedes; el gerente, solo la suya.
  private async sedes(a: Actor): Promise<Sede[]> {
    if (!['ADMIN_EMPRESA', 'GERENTE'].includes(a.rol) || !a.empresaId) throw new ForbiddenException('No tienes permisos para esta vista');
    const control: any = this.prisma.control || this.prisma;
    const sucursales: any[] = await control.sucursal.findMany({ where: { empresaId: a.empresaId, activo: true, ...(a.rol === 'GERENTE' ? { id: a.sucursalId } : {}) }, select: { id: true, nombre: true }, orderBy: { id: 'asc' } });
    if (!this.prisma.aislamientoActivo) return sucursales.map((s) => ({ sucursalId: s.id, nombre: s.nombre, db: this.prisma }));
    const bases: any[] = await this.prisma.control.baseSede.findMany({ where: { empresaId: a.empresaId, estado: 'ACTIVA' }, select: { sucursalId: true } });
    const activas = new Set(bases.map((b) => b.sucursalId));
    const lista: Sede[] = [];
    for (const s of sucursales.filter((x) => activas.has(x.id))) {
      // Sin conexión a la sede, se reporta como sede sin datos en lugar de fallar todo.
      const db = await this.prisma.contexto(a.empresaId, s.id).then((c) => c.cliente).catch(() => null);
      lista.push({ sucursalId: s.id, nombre: s.nombre, db });
    }
    return lista;
  }

  // Una sede que no responde no tumba el resumen: se marca con error.
  private async porSede<T>(sedes: Sede[], fn: (s: Sede) => Promise<T>) {
    return Promise.all(sedes.map(async (s) => {
      try {
        return { sucursalId: s.sucursalId, nombre: s.nombre, ok: true as const, ...(await fn(s)) };
      } catch (e) {
        this.logger.warn(`No se pudo leer la sede ${s.sucursalId}: ${e}`);
        return { sucursalId: s.sucursalId, nombre: s.nombre, ok: false as const };
      }
    }));
  }

  async resumen(a: Actor, fecha?: unknown) {
    const dia = diaBogota(fecha);
    const antes = semanaAntes(dia);
    const sedes = await this.sedes(a);
    const mesDia = diasDelMes(dia.fecha.slice(0, 7), dia.fecha);
    const metas = await this.leerMetas(a.empresaId, dia.fecha.slice(0, 7)).catch(() => ({ sedes: {}, personas: {} }) as MetasMes);
    const filas = await this.porSede(sedes, async ({ sucursalId, db }) => {
      const base = { sucursalId, sucursal: { empresaId: a.empresaId } };
      const extra: ExtraSede | null = await extraSede(db, a.empresaId, sucursalId, dia).catch((e) => { this.logger.warn(`Resumen extra de la sede ${sucursalId}: ${e}`); return null; });
      const metaSede = metas.sedes[String(sucursalId)];
      const delMes = metaSede ? await db.pedido.aggregate({ where: { ...base, estado: { not: 'ANULADO' }, creadoEn: { gte: mesDia.inicio, lte: dia.fin } }, _sum: { total: true } }) : null;
      const [ventas, previas, anuladas, abiertas, cerradas, productos, ingredientes] = await Promise.all([
        db.pedido.findMany({ where: { ...base, estado: { not: 'ANULADO' }, creadoEn: { gte: dia.inicio, lte: dia.fin } }, select: { total: true, descuento: true, creadoEn: true }, take: 50000 }),
        db.pedido.aggregate({ where: { ...base, estado: { not: 'ANULADO' }, creadoEn: { gte: antes.inicio, lte: antes.fin } }, _sum: { total: true }, _count: { _all: true } }),
        db.pedido.aggregate({ where: { ...base, estado: 'ANULADO', creadoEn: { gte: dia.inicio, lte: dia.fin } }, _sum: { total: true }, _count: { _all: true } }),
        db.caja.findMany({ where: { sucursalId, estado: 'ABIERTA' }, select: { id: true, abiertaEn: true, montoInicial: true, usuario: { select: { nombre: true } } } }),
        db.caja.findMany({ where: { sucursalId, estado: 'CERRADA', cerradaEn: { gte: dia.inicio, lte: dia.fin } }, select: { id: true, diferencia: true, cerradaEn: true, usuario: { select: { nombre: true } } } }),
        db.producto.findMany({ where: { empresaId: a.empresaId, activo: true, controlaStock: true }, select: { stockActual: true, stockMinimo: true }, take: 5000 }),
        db.ingrediente.findMany({ where: { empresaId: a.empresaId, activo: true }, select: { stock: true, stockMinimo: true }, take: 5000 }),
      ]);
      const total = dinero(ventas.reduce((s: number, v: any) => s + Number(v.total), 0));
      const porHora = Array.from({ length: 24 }, () => 0);
      for (const v of ventas) porHora[horaBogota(v.creadoEn)] += Number(v.total);
      const totalAnterior = dinero(previas._sum.total);
      const diferencias = cerradas.filter((c: any) => c.diferencia !== null && Math.abs(Number(c.diferencia)) > 1000);
      return {
        ventas: total,
        cantidad: ventas.length,
        ticketPromedio: ventas.length ? dinero(total / ventas.length) : 0,
        descuentos: dinero(ventas.reduce((s: number, v: any) => s + Number(v.descuento), 0)),
        semanaAnterior: { ventas: totalAnterior, cantidad: previas._count._all, variacion: variacion(total, totalAnterior) },
        anuladas: { cantidad: anuladas._count._all, monto: dinero(anuladas._sum.total) },
        porHora: porHora.map((x) => dinero(x)),
        cajasAbiertas: abiertas.map((c: any) => ({ id: c.id, cajero: c.usuario?.nombre || '', desde: c.abiertaEn, base: dinero(c.montoInicial) })),
        diferencias: diferencias.map((c: any) => ({ id: c.id, cajero: c.usuario?.nombre || '', diferencia: dinero(c.diferencia), cerradaEn: c.cerradaEn })),
        stockBajo: productos.filter((p: any) => p.stockActual <= p.stockMinimo).length + ingredientes.filter((i: any) => Number(i.stock) <= Number(i.stockMinimo)).length,
        extra,
        meta: metaSede ? avanceMeta(dinero(delMes?._sum.total), metaSede, mesDia.diasTranscurridos, mesDia.diasMes) : null,
      };
    });
    const ok = filas.filter((f): f is Extract<typeof f, { ok: true }> => f.ok);
    const suma = (fn: (f: (typeof ok)[number]) => number) => dinero(ok.reduce((s, f) => s + fn(f), 0));
    const ventas = suma((f) => f.ventas), anterior = suma((f) => f.semanaAnterior.ventas), cantidad = ok.reduce((s, f) => s + f.cantidad, 0);
    const alertas = [
      ...ok.flatMap((f) => f.diferencias.map((d) => ({ tipo: 'DIFERENCIA_CAJA', sede: f.nombre, texto: `Caja de ${d.cajero} cerró con ${d.diferencia > 0 ? 'sobrante' : 'faltante'} de $${Math.abs(d.diferencia).toLocaleString('es-CO')}` }))),
      ...ok.filter((f) => f.anuladas.cantidad > 0).map((f) => ({ tipo: 'ANULACIONES', sede: f.nombre, texto: `${f.anuladas.cantidad} ventas anuladas por $${f.anuladas.monto.toLocaleString('es-CO')}` })),
      ...ok.flatMap((f) => (f.extra ? alertasExtra(f.nombre, f.extra) : [])),
      ...ok.filter((f) => f.meta?.estado === 'EN_RIESGO').map((f) => ({ tipo: 'META', sede: f.nombre, texto: `La meta del mes va en riesgo: ${f.meta!.avance}% con proyección de $${Math.round(f.meta!.proyeccion).toLocaleString('es-CO')}` })),
      ...ok.filter((f) => f.stockBajo > 0).map((f) => ({ tipo: 'STOCK_BAJO', sede: f.nombre, texto: `${f.stockBajo} productos o insumos en el mínimo` })),
      ...filas.filter((f) => !f.ok).map((f) => ({ tipo: 'SEDE_SIN_DATOS', sede: f.nombre, texto: 'No se pudieron leer los datos de esta sede' })),
    ];
    return {
      fecha: dia.fecha,
      totales: { ventas, cantidad, ticketPromedio: cantidad ? dinero(ventas / cantidad) : 0, semanaAnterior: anterior, variacion: variacion(ventas, anterior), cajasAbiertas: ok.reduce((s, f) => s + f.cajasAbiertas.length, 0) },
      sedes: filas,
      alertas,
    };
  }

  // Clientes habituales que dejaron de comprar, en todas las sedes que el usuario puede ver.
  async clientesInactivos(a: Actor, dias?: unknown) {
    const minimo = diasInactivo(dias);
    const sedes = await this.sedes(a);
    const filas: CompraSede[] = [];
    const lecturas = await this.porSede(sedes, async ({ sucursalId, nombre, db }) => {
      const grupos: any[] = await db.pedido.groupBy({
        by: ['clienteId'],
        where: { sucursalId, sucursal: { empresaId: a.empresaId }, estado: { not: 'ANULADO' }, clienteId: { not: null } },
        _count: { _all: true }, _sum: { total: true }, _min: { creadoEn: true }, _max: { creadoEn: true },
      });
      const habituales = grupos.filter((g) => g._count._all >= 2);
      const clientes: any[] = habituales.length ? await db.cliente.findMany({
        where: { empresaId: a.empresaId, activo: true, id: { in: habituales.map((g) => g.clienteId) } },
        select: { id: true, nombre: true, documento: true, telefono: true, email: true },
      }) : [];
      const porId = new Map(clientes.map((c) => [c.id, c]));
      for (const g of habituales) {
        const cliente = porId.get(g.clienteId);
        if (cliente) filas.push({ sede: nombre, cliente, compras: g._count._all, gastado: Number(g._sum.total || 0), primera: new Date(g._min.creadoEn), ultima: new Date(g._max.creadoEn) });
      }
      return {};
    });
    const clientes = clientesInactivos(filas, minimo);
    return {
      dias: minimo,
      clientes: clientes.slice(0, 500),
      total: clientes.length,
      conWhatsapp: clientes.filter((c) => c.whatsapp).length,
      gastadoHistorico: clientes.reduce((s, c) => s + c.gastado, 0),
      sedesSinDatos: lecturas.filter((l) => !l.ok).map((l) => l.nombre),
    };
  }

  // Control por usuario: ventas, descuentos, anulaciones, devoluciones, correcciones y diferencias de caja.
  async control(a: Actor, desde: unknown, hasta: unknown) {
    const { inicio, fin } = rango(desde, hasta);
    const sedes = await this.sedes(a);
    const personas = new Map<string, ControlUsuario>();
    const lecturas = await this.porSede(sedes, async ({ sucursalId, nombre, db }) => {
      const periodo = { gte: inicio, lte: fin };
      const [usuarios, ventas, anulaciones, devoluciones, eventos, cajas] = await Promise.all([
        db.usuario.findMany({ where: { empresaId: a.empresaId }, select: { id: true, nombre: true, email: true, rol: true } }),
        db.pedido.findMany({ where: { sucursalId, sucursal: { empresaId: a.empresaId }, estado: { not: 'ANULADO' }, creadoEn: periodo }, select: { usuarioId: true, total: true, descuento: true }, take: 100000 }),
        db.movimientoFinanciero.findMany({ where: { empresaId: a.empresaId, sucursalId, tipo: 'EGRESO', categoria: 'VENTA', descripcion: { startsWith: 'Anulación de venta' }, creadoEn: periodo }, select: { usuarioId: true, monto: true }, take: 20000 }),
        db.operacionVentaCaja.findMany({ where: { empresaId: a.empresaId, tipo: 'DEVOLUCION', creadoEn: periodo, caja: { sucursalId } }, select: { usuarioId: true, monto: true }, take: 20000 }),
        db.eventoCaja.findMany({ where: { tipo: { in: ['EDICION_PAGO', 'APERTURA_IRREGULAR'] }, creadoEn: periodo, caja: { sucursalId } }, select: { usuarioId: true, tipo: true }, take: 20000 }),
        db.caja.findMany({ where: { sucursalId, estado: 'CERRADA', cerradaEn: periodo }, select: { usuarioId: true, diferencia: true }, take: 5000 }),
      ]);
      const porId = new Map<number, any>(usuarios.map((u: any) => [u.id, u]));
      // Con aislamiento los ids cambian entre sedes; el correo identifica a la persona.
      const de = (id: number) => {
        const u = porId.get(id);
        const clave = u?.email ? String(u.email).toLowerCase() : `id:${id}`;
        let p = personas.get(clave);
        if (!p) personas.set(clave, (p = nuevoControl(clave, u?.nombre || `Usuario ${id}`, u?.rol || '')));
        if (!p.sedes.includes(nombre)) p.sedes.push(nombre);
        return p;
      };
      for (const v of ventas) { const p = de(v.usuarioId); p.ventas++; p.totalVendido += Number(v.total); p.descuentos += Number(v.descuento); }
      for (const m of anulaciones) { const p = de(m.usuarioId); p.anulaciones++; p.montoAnulado += Number(m.monto); }
      for (const d of devoluciones) { const p = de(d.usuarioId); p.devoluciones++; p.montoDevuelto += Number(d.monto); }
      for (const e of eventos) { const p = de(e.usuarioId); if (e.tipo === 'EDICION_PAGO') p.correccionesPago++; else p.aperturasIrregulares++; }
      for (const c of cajas) if (c.diferencia !== null && Math.abs(Number(c.diferencia)) > 1000) { const p = de(c.usuarioId); p.diferenciasCaja++; p.faltanteCaja += Number(c.diferencia); }
      return {};
    });
    const lista = [...personas.values()].map((p) => {
      const r = { ...p, totalVendido: dinero(p.totalVendido), descuentos: dinero(p.descuentos), montoAnulado: dinero(p.montoAnulado), montoDevuelto: dinero(p.montoDevuelto), faltanteCaja: dinero(p.faltanteCaja) };
      return { ...r, alertas: alertasControl(r) };
    });
    lista.sort((x, y) => y.alertas.length - x.alertas.length || y.totalVendido - x.totalVendido);
    return { personas: lista, sedesSinDatos: lecturas.filter((l) => !l.ok).map((l) => l.nombre) };
  }

  // Pronóstico de ventas de los próximos días por sede, con fines de semana y festivos.
  async pronostico(a: Actor, dias?: unknown) {
    const n = dias === undefined || dias === '' ? 14 : Number(dias);
    if (!Number.isInteger(n) || n < 1 || n > 31) throw new BadRequestException('Los días deben estar entre 1 y 31');
    const hoy = fechaBogota(new Date());
    const desde = new Date(Date.parse(`${sumarDias(hoy, -400)}T05:00:00Z`));
    const desdeProductos = new Date(Date.parse(`${sumarDias(hoy, -56)}T05:00:00Z`));
    const sedes = await this.sedes(a);
    const lineas: Array<{ fecha: string; producto: string; cantidad: number }> = [];
    const filas = await this.porSede(sedes, async ({ sucursalId, db }) => {
      const where = { sucursalId, sucursal: { empresaId: a.empresaId }, estado: { not: 'ANULADO' } };
      const [ventas, detalles] = await Promise.all([
        db.pedido.findMany({ where: { ...where, creadoEn: { gte: desde } }, select: { total: true, creadoEn: true }, take: 400000 }),
        db.detallePedido.findMany({
          where: { pedido: { ...where, creadoEn: { gte: desdeProductos } }, producto: { ventaGranel: false } },
          select: { cantidad: true, factorUnidades: true, pedido: { select: { creadoEn: true } }, producto: { select: { nombre: true } } }, take: 200000,
        }),
      ]);
      for (const d of detalles) lineas.push({ fecha: fechaBogota(new Date(d.pedido.creadoEn)), producto: d.producto?.nombre || 'Producto', cantidad: Number(d.cantidad) * Number(d.factorUnidades || 1) });
      const resultado = pronosticar(historia(ventas.map((v: any) => ({ fecha: fechaBogota(new Date(v.creadoEn)), total: Number(v.total) }))), hoy, n);
      return resultado;
    });
    const ok = filas.filter((f): f is Extract<typeof f, { ok: true }> => f.ok);
    // En festivo, los productos se ajustan con el mismo factor que las ventas.
    const factor = (i: number) => {
      const normal = ok.reduce((s, f) => s + f.dias[i].normal, 0);
      return normal > 0 ? ok.reduce((s, f) => s + f.dias[i].esperado, 0) / normal : 1;
    };
    const total = Array.from({ length: n }, (_, i) => {
      const fecha = sumarDias(hoy, i);
      const dia = ok.map((f) => f.dias[i]);
      const sumar = (k: 'esperado' | 'minimo' | 'maximo') => dia.reduce((s, d) => s + d[k], 0);
      const pasadas = dia.filter((d) => d.semanaPasada !== null);
      return {
        fecha, diaSemana: dia[0]?.diaSemana ?? new Date(`${fecha}T12:00:00Z`).getUTCDay(), festivo: dia[0]?.festivo ?? null,
        esperado: sumar('esperado'), minimo: sumar('minimo'), maximo: sumar('maximo'),
        semanaPasada: pasadas.length ? pasadas.reduce((s, d) => s + (d.semanaPasada || 0), 0) : null,
        productos: productosEsperados(lineas, fecha, hoy, factor(i)),
      };
    });
    return {
      hoy, dias: total,
      sedes: filas.map((f) => (f.ok ? { sucursalId: f.sucursalId, nombre: f.nombre, ok: true, festivos: f.festivos, dias: f.dias } : f)),
      sinHistoria: ok.every((f) => f.dias.every((d) => d.semanas === 0)),
    };
  }

  // Metas de ventas del mes por sede y por persona. Se guardan en la base central; la última gana.
  private async leerMetas(empresaId: number, mes: string): Promise<MetasMes> {
    const control: any = this.prisma.control || this.prisma;
    const fila = await control.auditoria.findFirst({ where: { empresaId, entidad: 'MetaVentas', accion: `CONFIGURAR:${mes}` }, orderBy: { id: 'desc' }, select: { detalle: true } });
    return limpiarMetas(fila?.detalle);
  }

  async metas(a: Actor, mesTexto?: unknown) {
    const mes = mesMeta(mesTexto, fechaBogota(new Date()));
    const { inicio, fin, diasMes, diasTranscurridos } = diasDelMes(mes, fechaBogota(new Date()));
    const sedes = await this.sedes(a);
    const metas = await this.leerMetas(a.empresaId, mes);
    const personas = new Map<string, { clave: string; nombre: string; rol: string; sedes: string[]; vendido: number; ventas: number }>();
    const filas = await this.porSede(sedes, async ({ sucursalId, nombre, db }) => {
      const [usuarios, ventas] = await Promise.all([
        db.usuario.findMany({ where: { empresaId: a.empresaId }, select: { id: true, nombre: true, email: true, rol: true, activo: true, sucursalId: true } }),
        db.pedido.findMany({ where: { sucursalId, sucursal: { empresaId: a.empresaId }, estado: { not: 'ANULADO' }, creadoEn: { gte: inicio, lte: fin } }, select: { usuarioId: true, total: true }, take: 200000 }),
      ]);
      const porId = new Map<number, any>(usuarios.map((u: any) => [u.id, u]));
      const de = (id: number) => {
        const u = porId.get(id);
        const clave = u?.email ? String(u.email).toLowerCase() : `id:${id}`;
        let p = personas.get(clave);
        if (!p) personas.set(clave, (p = { clave, nombre: u?.nombre || `Usuario ${id}`, rol: u?.rol || '', sedes: [], vendido: 0, ventas: 0 }));
        if (!p.sedes.includes(nombre)) p.sedes.push(nombre);
        return p;
      };
      // El equipo de la sede y quien tiene meta aparecen aunque aún no hayan vendido, para poder asignarles meta.
      for (const u of usuarios) {
        const clave = u.email ? String(u.email).toLowerCase() : `id:${u.id}`;
        if (u.activo !== false && (metas.personas[clave] || (u.sucursalId === sucursalId && ['CAJERO', 'GERENTE'].includes(u.rol)))) de(u.id);
      }
      let vendido = 0;
      for (const v of ventas) { const p = de(v.usuarioId); p.vendido += Number(v.total); p.ventas++; vendido += Number(v.total); }
      return { vendido: dinero(vendido) };
    });
    const avance = (vendido: number, meta: number | undefined) => avanceMeta(vendido, meta, diasTranscurridos, diasMes);
    return {
      mes, diasMes, diasTranscurridos, puedeEditar: a.rol === 'ADMIN_EMPRESA',
      sedes: filas.map((f) => ({ sucursalId: f.sucursalId, nombre: f.nombre, ok: f.ok, vendido: f.ok ? f.vendido : 0, ...avance(f.ok ? f.vendido : 0, metas.sedes[String(f.sucursalId)]) })),
      personas: [...personas.values()]
        .map((p) => ({ ...p, vendido: dinero(p.vendido), ...avance(p.vendido, metas.personas[p.clave]) }))
        .sort((x, y) => (y.meta ? 1 : 0) - (x.meta ? 1 : 0) || y.vendido - x.vendido),
      sedesSinDatos: filas.filter((f) => !f.ok).map((f) => f.nombre),
    };
  }

  async guardarMetas(a: Actor, cuerpo: any) {
    if (a.rol !== 'ADMIN_EMPRESA') throw new ForbiddenException('Solo el administrador de la empresa puede cambiar las metas');
    const mes = mesMeta(cuerpo?.mes, fechaBogota(new Date()));
    const metas = limpiarMetas(cuerpo);
    const sedes = new Set((await this.sedes(a)).map((s) => String(s.sucursalId)));
    for (const id of Object.keys(metas.sedes)) if (!sedes.has(id)) throw new BadRequestException('Una de las sedes no pertenece a tu empresa');
    const control: any = this.prisma.control || this.prisma;
    await this.prisma.conEscritura('METAS_VENTAS', () =>
      control.auditoria.create({ data: { empresaId: a.empresaId, usuarioId: this.prisma.aislamientoActivo ? null : a.id, entidad: 'MetaVentas', accion: `CONFIGURAR:${mes}`, detalle: { mes, ...metas } } }));
    return this.metas(a, mes);
  }

  // Tiempos de cocina: desde que se toma el pedido hasta que queda listo.
  async tiemposCocina(a: Actor, dias?: unknown, limite?: unknown) {
    const d = [1, 7, 30].includes(Number(dias)) ? Number(dias) : 7;
    const lim = Number.isInteger(Number(limite)) && Number(limite) >= 3 && Number(limite) <= 120 ? Number(limite) : 15;
    const desde = new Date(Date.now() - d * 86400000);
    const sedes = await this.sedes(a);
    const todos: TiempoListo[] = [];
    const filas = await this.porSede(sedes, async ({ db }) => {
      const eventos: any[] = await db.auditoria.findMany({ where: { empresaId: a.empresaId, entidad: ENTIDAD_TIEMPO_COCINA, accion: 'LISTO', creadoEn: { gte: desde } }, select: { entidadId: true, usuarioId: true, creadoEn: true, detalle: true }, orderBy: { id: 'asc' }, take: 20000 });
      const ids = [...new Set(eventos.map((e) => e.entidadId).filter((x) => Number.isInteger(x)))];
      const [usuarios, detalles] = await Promise.all([
        db.usuario.findMany({ where: { empresaId: a.empresaId }, select: { id: true, nombre: true } }),
        ids.length ? db.detallePedido.findMany({ where: { pedidoId: { in: ids } }, select: { pedidoId: true, producto: { select: { nombre: true } } }, take: 100000 }) : [],
      ]);
      const nombre = new Map<number, string>(usuarios.map((u: any) => [u.id, u.nombre]));
      const productos = new Map<number, string[]>();
      for (const x of detalles as any[]) productos.set(x.pedidoId, [...(productos.get(x.pedidoId) || []), x.producto?.nombre || 'Producto']);
      // Si un pedido se marcó listo varias veces, cuenta la primera.
      const vistos = new Set<number>();
      const lista: TiempoListo[] = [];
      for (const e of eventos) {
        const segundos = Number((e.detalle as any)?.segundos);
        if (vistos.has(e.entidadId) || !Number.isFinite(segundos)) continue;
        vistos.add(e.entidadId);
        lista.push({ pedidoId: e.entidadId, minutos: segundos / 60, hora: horaBogota(new Date(e.creadoEn)), cocinero: nombre.get(e.usuarioId) || 'Sin usuario', productos: productos.get(e.entidadId) || [] });
      }
      todos.push(...lista);
      return { resumen: resumirTiempos(lista, lim) };
    });
    return {
      dias: d,
      ...resumirTiempos(todos, lim),
      sedes: filas.map((f) => (f.ok ? { sucursalId: f.sucursalId, nombre: f.nombre, ok: true, total: f.resumen.total, promedio: f.resumen.promedio, porcentajeAtrasados: f.resumen.porcentajeAtrasados } : f)),
    };
  }

  // Ranking de sedes y personas por ventas, comparado con el periodo anterior de igual largo.
  async ranking(a: Actor, dias?: unknown) {
    const d = [7, 30].includes(Number(dias)) ? Number(dias) : 7;
    const fin = new Date();
    const inicio = new Date(fin.getTime() - d * 86400000);
    const previo = new Date(inicio.getTime() - d * 86400000);
    const sedes = await this.sedes(a);
    const personas = new Map<string, { clave: string; nombre: string; rol: string; sedes: string[]; ventas: number; vendido: number; anterior: number }>();
    const filas = await this.porSede(sedes, async ({ sucursalId, nombre: sede, db }) => {
      const where = { sucursalId, sucursal: { empresaId: a.empresaId }, estado: { not: 'ANULADO' } };
      const [usuarios, ventas, antes] = await Promise.all([
        db.usuario.findMany({ where: { empresaId: a.empresaId }, select: { id: true, nombre: true, email: true, rol: true } }),
        db.pedido.findMany({ where: { ...where, creadoEn: { gte: inicio, lte: fin } }, select: { usuarioId: true, total: true }, take: 200000 }),
        db.pedido.findMany({ where: { ...where, creadoEn: { gte: previo, lt: inicio } }, select: { usuarioId: true, total: true }, take: 200000 }),
      ]);
      const porId = new Map<number, any>(usuarios.map((u: any) => [u.id, u]));
      const de = (id: number) => {
        const u = porId.get(id);
        const clave = u?.email ? String(u.email).toLowerCase() : `id:${id}`;
        let p = personas.get(clave);
        if (!p) personas.set(clave, (p = { clave, nombre: u?.nombre || `Usuario ${id}`, rol: u?.rol || '', sedes: [], ventas: 0, vendido: 0, anterior: 0 }));
        if (!p.sedes.includes(sede)) p.sedes.push(sede);
        return p;
      };
      for (const v of ventas) { const p = de(v.usuarioId); p.ventas++; p.vendido += Number(v.total); }
      for (const v of antes) de(v.usuarioId).anterior += Number(v.total);
      const vendido = ventas.reduce((s: number, v: any) => s + Number(v.total), 0);
      const anterior = antes.reduce((s: number, v: any) => s + Number(v.total), 0);
      return { ventas: ventas.length, vendido: dinero(vendido), ticket: ventas.length ? dinero(vendido / ventas.length) : 0, variacion: variacion(vendido, anterior) };
    });
    const lista = [...personas.values()].filter((p) => p.ventas > 0).map((p) => ({
      clave: p.clave, nombre: p.nombre, rol: p.rol, sedes: p.sedes, ventas: p.ventas, vendido: dinero(p.vendido),
      ticket: dinero(p.vendido / p.ventas), variacion: variacion(p.vendido, p.anterior),
    })).sort((x, y) => y.vendido - x.vendido);
    const ok = filas.filter((f): f is Extract<typeof f, { ok: true }> => f.ok).sort((x, y) => y.vendido - x.vendido);
    return { dias: d, sedes: ok, personas: lista, sedesSinDatos: filas.filter((f) => !f.ok).map((f) => f.nombre) };
  }
}
