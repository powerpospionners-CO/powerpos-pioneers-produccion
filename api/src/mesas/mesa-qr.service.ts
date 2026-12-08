import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { jwtSecret } from '../auth/jwt-secret';
import { ActorMesa, MesasService } from './mesas.service';
import { DatosCuenta, leerPlano, lineaActiva, validarItems } from './mesas.reglas';

// Pedido desde la mesa con QR: el cliente ve el menú en su celular y pide. Por defecto el pedido
// llega como solicitud y el mesero lo confirma (evita bromas); en modo DIRECTO entra solo a la
// cuenta de la mesa y a cocina. El código de cada mesa es una firma que se puede renovar.
export type ModoPedidoQr = 'CONFIRMAR' | 'DIRECTO';
export type ConfigQrMesa = { activo: boolean; modo: ModoPedidoQr; version: number };
type ItemSolicitud = { productoId: number; nombre: string; cantidad: number; precio: number; observacion: string };
type DatosSolicitud = { items: ItemSolicitud[]; nombre: string; nota: string; total: number; creadaEn: string; resueltaPor?: string; motivo?: string };

const SUPERVISOR = ['ADMIN_EMPRESA', 'GERENTE'];
const PERSONAL = [...SUPERVISOR, 'CAJERO'];
const CONFIG_INICIAL: ConfigQrMesa = { activo: false, modo: 'CONFIRMAR', version: 1 };
const MAX_PENDIENTES_MESA = 3;
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '');

export function codigoMesa(secreto: string, empresaId: number, sucursalId: number, mesa: number, version: number) {
  return createHmac('sha256', secreto).update(`mesa:${empresaId}:${sucursalId}:${mesa}:${version}`).digest('base64url').slice(0, 20);
}

@Injectable()
export class MesaQrService {
  constructor(private readonly prisma: PrismaService, private readonly mesas: MesasService) {}

  private get db(): any { return this.prisma; }
  private sede(a: { empresaId: number; sucursalId: number }) { return { empresaId: a.empresaId, sucursalId: a.sucursalId }; }

  private async config(a: { empresaId: number; sucursalId: number }): Promise<ConfigQrMesa> {
    try {
      const r = await this.db.mesaRegistro.findUnique({ where: { empresaId_sucursalId_tipo_clave: { ...this.sede(a), tipo: 'CONFIG', clave: 'qr' } } });
      return { ...CONFIG_INICIAL, ...(r?.datos ?? {}) };
    } catch (e) {
      if (e?.code === 'P2021') return CONFIG_INICIAL;
      throw e;
    }
  }

  private async plano(a: { empresaId: number; sucursalId: number }) {
    try {
      const r = await this.db.mesaRegistro.findUnique({ where: { empresaId_sucursalId_tipo_clave: { ...this.sede(a), tipo: 'PLANO', clave: 'plano' } } });
      return leerPlano(r?.datos);
    } catch (e) {
      if (e?.code === 'P2021') return [];
      throw e;
    }
  }

  // ---------- Administración ----------
  async verConfig(a: ActorMesa) {
    if (!SUPERVISOR.includes(a.rol)) throw new ForbiddenException('Solo el administrador o el gerente configuran los QR de las mesas');
    const [config, plano] = await Promise.all([this.config(a), this.plano(a)]);
    const s = jwtSecret();
    return { ...config, mesas: plano.map((m) => ({ numero: m.numero, nombre: m.nombre, zona: m.zona, codigo: codigoMesa(s, a.empresaId, a.sucursalId, m.numero, config.version) })), empresaId: a.empresaId, sucursalId: a.sucursalId };
  }

  async configurar(a: ActorMesa, body: any) {
    if (!SUPERVISOR.includes(a.rol)) throw new ForbiddenException('Solo el administrador o el gerente configuran los QR de las mesas');
    await this.mesas.preparar();
    const actual = await this.config(a);
    const nueva: ConfigQrMesa = {
      activo: typeof body?.activo === 'boolean' ? body.activo : actual.activo,
      modo: body?.modo === 'DIRECTO' || body?.modo === 'CONFIRMAR' ? body.modo : actual.modo,
      version: body?.renovar === true ? actual.version + 1 : actual.version,
    };
    await this.db.mesaRegistro.upsert({
      where: { empresaId_sucursalId_tipo_clave: { ...this.sede(a), tipo: 'CONFIG', clave: 'qr' } },
      create: { id: randomUUID(), ...this.sede(a), tipo: 'CONFIG', clave: 'qr', estado: 'ACTIVO', datos: nueva, usuarioId: a.id },
      update: { datos: nueva, usuarioId: a.id },
    });
    return this.verConfig(a);
  }

  async solicitudes(a: ActorMesa) {
    if (!PERSONAL.includes(a.rol)) throw new ForbiddenException('Sin acceso');
    try {
      const filas: any[] = await this.db.mesaRegistro.findMany({ where: { ...this.sede(a), tipo: 'SOLICITUD', estado: 'PENDIENTE' }, orderBy: { creadoEn: 'asc' }, take: 100 });
      return filas.map((r) => ({ id: r.id, mesa: r.mesa, ...(r.datos as DatosSolicitud) }));
    } catch (e) {
      if (e?.code === 'P2021') return [];
      throw e;
    }
  }

  // El mesero acepta: abre la cuenta si hace falta, agrega los productos y los envía a cocina.
  async aceptar(a: ActorMesa, id: string) {
    if (!PERSONAL.includes(a.rol)) throw new ForbiddenException('Sin acceso');
    const r = await this.db.mesaRegistro.findFirst({ where: { ...this.sede(a), tipo: 'SOLICITUD', id: String(id).slice(0, 36) } });
    if (!r) throw new NotFoundException('Pedido no encontrado');
    if (r.estado !== 'PENDIENTE') throw new ConflictException('Este pedido ya fue atendido');
    const marcado = await this.db.mesaRegistro.updateMany({ where: { id: r.id, estado: 'PENDIENTE' }, data: { estado: 'ACEPTADA', datos: { ...r.datos, resueltaPor: a.nombre || 'Mesero' } } });
    if (!marcado.count) throw new ConflictException('Este pedido ya fue atendido');
    try {
      return await this.registrar(a, r.mesa, r.datos as DatosSolicitud);
    } catch (e) {
      await this.db.mesaRegistro.updateMany({ where: { id: r.id }, data: { estado: 'PENDIENTE', datos: r.datos } });
      throw e;
    }
  }

  async rechazar(a: ActorMesa, id: string, motivo: unknown) {
    if (!PERSONAL.includes(a.rol)) throw new ForbiddenException('Sin acceso');
    const r = await this.db.mesaRegistro.findFirst({ where: { ...this.sede(a), tipo: 'SOLICITUD', id: String(id).slice(0, 36) } });
    if (!r) throw new NotFoundException('Pedido no encontrado');
    const n = await this.db.mesaRegistro.updateMany({ where: { id: r.id, estado: 'PENDIENTE' }, data: { estado: 'RECHAZADA', datos: { ...r.datos, resueltaPor: a.nombre || 'Mesero', motivo: texto(motivo, 200) } } });
    if (!n.count) throw new ConflictException('Este pedido ya fue atendido');
    return { ok: true };
  }

  private async registrar(a: ActorMesa, mesa: number, s: DatosSolicitud) {
    const abierta = await this.db.mesaRegistro.findFirst({ where: { ...this.sede(a), tipo: 'CUENTA', estado: 'ABIERTA', mesa } });
    const cuenta = abierta ?? (await this.mesas.abrir(a, mesa, 1).catch(async (e) => {
      // Otro dispositivo la abrió al mismo tiempo: se usa esa cuenta.
      if (e instanceof ConflictException) return this.db.mesaRegistro.findFirst({ where: { ...this.sede(a), tipo: 'CUENTA', estado: 'ABIERTA', mesa } });
      throw e;
    }));
    const quien = s.nombre ? ` (${s.nombre})` : '';
    await this.mesas.agregar(a, cuenta.id, s.items.map((i, n) => ({ productoId: i.productoId, cantidad: i.cantidad, observacion: [i.observacion, n === 0 && (s.nota || quien) ? `QR${quien}${s.nota ? `: ${s.nota}` : ''}` : ''].filter(Boolean).join(' · ').slice(0, 200) })));
    return this.mesas.enviar(a, cuenta.id);
  }

  // ---------- Público (sin sesión) ----------
  private async validar(empresaId: number, sucursalId: number, mesa: unknown, codigo: unknown) {
    const numero = Number(mesa);
    const config = await this.config({ empresaId, sucursalId });
    if (!config.activo) throw new ForbiddenException('El pedido desde la mesa no está activo en este local. Pide al mesero.');
    if (!Number.isSafeInteger(numero) || typeof codigo !== 'string' || codigo !== codigoMesa(jwtSecret(), empresaId, sucursalId, numero, config.version))
      throw new ForbiddenException('Este código ya no es válido. Pide al mesero el QR actualizado.');
    const m = (await this.plano({ empresaId, sucursalId })).find((x) => x.numero === numero);
    if (!m) throw new NotFoundException('Esta mesa ya no existe');
    return { config, mesa: m };
  }

  private async productos(empresaId: number) {
    const ps: any[] = await this.db.producto.findMany({
      where: { empresaId, activo: true, disponible: true, unidadGranel: null, categoria: { activo: true } },
      select: { id: true, nombre: true, descripcion: true, precio: true, imagen: true, controlaStock: true, stockActual: true, categoria: { select: { id: true, nombre: true } } },
      orderBy: { nombre: 'asc' }, take: 1000,
    });
    return ps.filter((p) => !p.controlaStock || p.stockActual > 0);
  }

  async menu(empresaId: number, sucursalId: number, mesa: unknown, codigo: unknown) {
    const { config, mesa: m } = await this.validar(empresaId, sucursalId, mesa, codigo);
    const [empresa, productos, cuenta] = await Promise.all([
      this.db.empresa.findUnique({ where: { id: empresaId }, select: { nombre: true, logo: true } }),
      this.productos(empresaId),
      this.db.mesaRegistro.findFirst({ where: { empresaId, sucursalId, tipo: 'CUENTA', estado: 'ABIERTA', mesa: m.numero } }),
    ]);
    const categorias = new Map<number, { id: number; nombre: string; productos: any[] }>();
    for (const p of productos) {
      const c = categorias.get(p.categoria.id) ?? { id: p.categoria.id, nombre: p.categoria.nombre, productos: [] };
      c.productos.push({ id: p.id, nombre: p.nombre, descripcion: p.descripcion || '', precio: Number(p.precio), imagen: p.imagen || null });
      categorias.set(p.categoria.id, c);
    }
    const d = cuenta?.datos as DatosCuenta | undefined;
    const lineas = (d?.lineas ?? []).filter(lineaActiva);
    return {
      negocio: empresa?.nombre ?? '', logo: empresa?.logo ?? null, mesa: m.numero, nombreMesa: m.nombre, modo: config.modo,
      categorias: [...categorias.values()].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')),
      // Lo que lleva la mesa: sin datos de personas, solo productos y total.
      cuenta: d ? { lineas: lineas.map((l) => ({ nombre: l.nombre, cantidad: l.cantidad, total: Math.round(l.cantidad * l.precioUnitario), enCocina: l.ronda !== null, pagada: l.pagada !== null })), total: Math.round(lineas.filter((l) => l.pagada === null).reduce((s, l) => s + l.cantidad * l.precioUnitario, 0)) } : null,
    };
  }

  async pedir(empresaId: number, sucursalId: number, mesa: unknown, body: any) {
    const { config, mesa: m } = await this.validar(empresaId, sucursalId, mesa, body?.codigo);
    const lista = validarItems(body?.items);
    const productos = new Map((await this.productos(empresaId)).map((p) => [p.id, p]));
    const items: ItemSolicitud[] = lista.map((i) => {
      const p = productos.get(i.productoId);
      if (!p) throw new BadRequestException('Un producto ya no está disponible. Actualiza el menú.');
      return { productoId: p.id, nombre: p.nombre, cantidad: i.cantidad, precio: Number(p.precio), observacion: i.observacion };
    });
    if (items.reduce((s, i) => s + i.cantidad, 0) > 60) throw new BadRequestException('Para pedidos tan grandes, pide directamente al mesero');
    const datos: DatosSolicitud = { items, nombre: texto(body?.nombre, 40), nota: texto(body?.nota, 200), total: Math.round(items.reduce((s, i) => s + i.cantidad * i.precio, 0)), creadaEn: new Date().toISOString() };
    await this.mesas.preparar();
    const pendientes = await this.db.mesaRegistro.count({ where: { empresaId, sucursalId, tipo: 'SOLICITUD', estado: 'PENDIENTE', mesa: m.numero } });
    if (pendientes >= MAX_PENDIENTES_MESA) throw new ConflictException('Ya hay pedidos de esta mesa esperando al mesero. Espera a que los confirme.');
    const id = randomUUID();
    await this.db.mesaRegistro.create({ data: { id, empresaId, sucursalId, tipo: 'SOLICITUD', clave: id, estado: 'PENDIENTE', mesa: m.numero, datos, usuarioId: 0 } });
    if (config.modo === 'DIRECTO') {
      await this.aceptar({ id: 0, nombre: 'Pedido QR', rol: 'CAJERO', empresaId, sucursalId }, id);
      return { estado: 'EN_COCINA', total: datos.total };
    }
    return { estado: 'POR_CONFIRMAR', total: datos.total };
  }
}
