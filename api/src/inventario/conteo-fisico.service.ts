import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { motorBase } from '../prisma/mysql-adapter';

// Conteo físico de inventario desde el celular: cada quien cuenta a ciegas (sin ver la existencia
// del sistema), el administrador revisa las diferencias valorizadas y al aplicar se registran
// ajustes. La diferencia se mide contra la existencia al momento de contar cada ítem, así las
// ventas que pasen durante el conteo no se cuentan dos veces.
export type ActorConteo = { id: number; nombre?: string; rol: string; empresaId: number; sucursalId: number };
export type ItemConteo = {
  k: string; tipo: 'INGREDIENTE' | 'PRODUCTO'; id: number; nombre: string; unidad: string; grupo: string; codigo: string | null;
  costo: number; esperado: number; contado: number | null; alContar: number | null; por: string | null; en: string | null;
};
type DatosConteo = { items: ItemConteo[]; nota?: string };
export type EstadoConteo = 'ABIERTO' | 'REVISION' | 'APLICADO' | 'DESCARTADO';

const SUPERVISORES = ['ADMIN_EMPRESA', 'GERENTE'];
const CONTADORES = [...SUPERVISORES, 'CAJERO', 'COCINERO'];
const MAX_ITEMS = 1500;
const redondear = (n: number) => Math.round(n * 1000) / 1000;
const dinero = (n: number) => Math.round(n * 100) / 100;

export function diferencia(i: ItemConteo) {
  if (i.contado === null || i.alContar === null) return null;
  const d = redondear(i.contado - i.alContar);
  return { cantidad: d, valor: dinero(d * i.costo) };
}

export function resumenConteo(items: ItemConteo[]) {
  let contados = 0, faltante = 0, sobrante = 0, conDiferencia = 0;
  for (const i of items) {
    const d = diferencia(i);
    if (!d) continue;
    contados++;
    if (d.cantidad !== 0) conDiferencia++;
    if (d.valor < 0) faltante += -d.valor; else sobrante += d.valor;
  }
  return { total: items.length, contados, conDiferencia, faltante: dinero(faltante), sobrante: dinero(sobrante), neto: dinero(sobrante - faltante) };
}

@Injectable()
export class ConteoFisicoService {
  private tablaLista = false;
  constructor(private readonly prisma: PrismaService) {}

  private async preparar() {
    if (this.tablaLista) return;
    const mysql = motorBase() === 'mysql';
    await this.prisma.$executeRawUnsafe(
      mysql
        ? `CREATE TABLE IF NOT EXISTS conteos_fisicos (id VARCHAR(36) NOT NULL PRIMARY KEY, empresaId INT NOT NULL, sucursalId INT NOT NULL, nombre VARCHAR(120) NOT NULL, estado VARCHAR(16) NOT NULL, datos JSON NOT NULL, version INT NOT NULL DEFAULT 0, usuarioId INT NOT NULL, resueltoPor INT NULL, creadoEn DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), actualizadoEn DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3), KEY conteo_fisico_estado (empresaId,sucursalId,estado)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`
        : `CREATE TABLE IF NOT EXISTS conteos_fisicos (id VARCHAR(36) PRIMARY KEY, "empresaId" INTEGER NOT NULL, "sucursalId" INTEGER NOT NULL, nombre VARCHAR(120) NOT NULL, estado VARCHAR(16) NOT NULL, datos JSONB NOT NULL, version INTEGER NOT NULL DEFAULT 0, "usuarioId" INTEGER NOT NULL, "resueltoPor" INTEGER, "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "actualizadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
    );
    if (!mysql) await this.prisma.$executeRawUnsafe(`CREATE INDEX IF NOT EXISTS conteo_fisico_estado ON conteos_fisicos ("empresaId","sucursalId",estado)`);
    this.tablaLista = true;
  }

  private supervisor(a: ActorConteo) {
    if (!SUPERVISORES.includes(a.rol)) throw new ForbiddenException('Solo el administrador o el gerente pueden hacer esto');
  }
  private contador(a: ActorConteo) {
    if (!CONTADORES.includes(a.rol)) throw new ForbiddenException('No tienes permiso para contar inventario');
  }
  private scope(a: ActorConteo) { return { empresaId: a.empresaId, sucursalId: a.sucursalId }; }

  private async buscar(a: ActorConteo, id: string) {
    const c = await (this.prisma as any).conteoFisico.findFirst({ where: { id: String(id), ...this.scope(a) } });
    if (!c) throw new NotFoundException('No se encontró ese conteo');
    return c;
  }

  // Lo que ve cada quien: el que cuenta no ve la existencia del sistema ni las diferencias.
  private vista(a: ActorConteo, c: any) {
    const datos: DatosConteo = c.datos ?? { items: [] };
    const ve = SUPERVISORES.includes(a.rol);
    return {
      id: c.id, nombre: c.nombre, estado: c.estado as EstadoConteo, creadoEn: c.creadoEn, actualizadoEn: c.actualizadoEn, version: c.version, nota: datos.nota ?? '',
      resumen: ve ? resumenConteo(datos.items) : { total: datos.items.length, contados: datos.items.filter((i) => i.contado !== null).length },
      items: datos.items.map((i) => ve
        ? { ...i, diferencia: diferencia(i) }
        : { k: i.k, tipo: i.tipo, id: i.id, nombre: i.nombre, unidad: i.unidad, grupo: i.grupo, codigo: i.codigo, contado: i.contado, por: i.por, en: i.en }),
    };
  }

  async listar(a: ActorConteo) {
    this.contador(a);
    await this.preparar();
    const filas: any[] = await (this.prisma as any).conteoFisico.findMany({ where: { ...this.scope(a) }, orderBy: { creadoEn: 'desc' }, take: 50 });
    return filas.map((c) => { const v = this.vista(a, c); return { ...v, items: undefined }; });
  }

  async detalle(a: ActorConteo, id: string) {
    this.contador(a);
    await this.preparar();
    return this.vista(a, await this.buscar(a, id));
  }

  // Arma la lista a contar: insumos, productos con control de stock o ambos; opcionalmente una categoría.
  async crear(a: ActorConteo, body: any) {
    this.supervisor(a);
    await this.preparar();
    const nombre = typeof body?.nombre === 'string' ? body.nombre.trim().slice(0, 120) : '';
    if (nombre.length < 2) throw new BadRequestException('Ponle un nombre al conteo, por ejemplo «Bodega» o «Nevera bebidas»');
    const incluir = ['INSUMOS', 'PRODUCTOS', 'TODO'].includes(body?.incluir) ? body.incluir : 'TODO';
    const categoriaId = body?.categoriaId ? Number(body.categoriaId) : null;
    const abiertos = await (this.prisma as any).conteoFisico.count({ where: { ...this.scope(a), estado: { in: ['ABIERTO', 'REVISION'] } } });
    if (abiertos >= 5) throw new ConflictException('Ya hay 5 conteos sin cerrar. Aplica o descarta alguno antes de crear otro.');
    const [ingredientes, productos] = await Promise.all([
      incluir === 'PRODUCTOS' || categoriaId ? [] : this.prisma.ingrediente.findMany({ where: { empresaId: a.empresaId, activo: true }, select: { id: true, nombre: true, unidad: true, stock: true, costoUnitario: true }, orderBy: { nombre: 'asc' }, take: MAX_ITEMS }),
      incluir === 'INSUMOS' ? [] : this.prisma.producto.findMany({
        where: { empresaId: a.empresaId, activo: true, controlaStock: true, esCombo: false, ...(categoriaId ? { categoriaId } : {}) },
        select: { id: true, nombre: true, stockActual: true, costo: true, codigoBarras: true, unidadGranel: true, categoria: { select: { nombre: true } } }, orderBy: { nombre: 'asc' }, take: MAX_ITEMS,
      }),
    ]);
    const items: ItemConteo[] = [
      ...ingredientes.map((i: any) => ({ k: `I:${i.id}`, tipo: 'INGREDIENTE' as const, id: i.id, nombre: i.nombre, unidad: i.unidad, grupo: 'Insumos', codigo: null, costo: Number(i.costoUnitario ?? 0), esperado: Number(i.stock), contado: null, alContar: null, por: null, en: null })),
      ...productos.map((p: any) => ({ k: `P:${p.id}`, tipo: 'PRODUCTO' as const, id: p.id, nombre: p.nombre, unidad: p.unidadGranel || 'und', grupo: p.categoria?.nombre || 'Productos', codigo: p.codigoBarras || null, costo: Number(p.costo ?? 0), esperado: p.stockActual, contado: null, alContar: null, por: null, en: null })),
    ].slice(0, MAX_ITEMS);
    if (!items.length) throw new BadRequestException('No hay insumos ni productos con control de existencias para contar');
    const id = randomUUID();
    const c = await (this.prisma as any).conteoFisico.create({ data: { id, ...this.scope(a), nombre, estado: 'ABIERTO', datos: { items }, version: 0, usuarioId: a.id } });
    return this.vista(a, c);
  }

  // Cambia los datos con control de versión: si dos personas guardan a la vez, se reintenta sobre lo último.
  private async modificar(a: ActorConteo, id: string, cambio: (c: any, datos: DatosConteo) => Promise<void> | void) {
    for (let intento = 0; intento < 4; intento++) {
      const c = await this.buscar(a, id);
      const datos: DatosConteo = structuredClone(c.datos ?? { items: [] });
      await cambio(c, datos);
      const r = await (this.prisma as any).conteoFisico.updateMany({ where: { id: c.id, version: c.version }, data: { datos, version: c.version + 1 } });
      if (r.count === 1) return this.vista(a, { ...c, datos, version: c.version + 1, actualizadoEn: new Date() });
    }
    throw new ConflictException('Muchas personas están guardando a la vez. Intenta de nuevo.');
  }

  async contar(a: ActorConteo, id: string, body: any) {
    this.contador(a);
    await this.preparar();
    const k = String(body?.k ?? '');
    const borrar = body?.cantidad === null || body?.cantidad === '';
    const cantidad = borrar ? null : Number(body?.cantidad);
    if (cantidad !== null && (!Number.isFinite(cantidad) || cantidad < 0 || cantidad > 9999999)) throw new BadRequestException('Escribe una cantidad entre 0 y 9.999.999');
    const vista = await this.modificar(a, id, async (c, datos) => {
      if (c.estado !== 'ABIERTO') throw new BadRequestException('Este conteo ya se envió a revisión; no se puede cambiar');
      const item = datos.items.find((i) => i.k === k);
      if (!item) throw new NotFoundException('Ese producto no está en este conteo');
      if (cantidad !== null && item.tipo === 'PRODUCTO' && !Number.isInteger(cantidad)) throw new BadRequestException(`${item.nombre} se cuenta en unidades enteras (${item.unidad})`);
      if (cantidad === null) Object.assign(item, { contado: null, alContar: null, por: null, en: null });
      else {
        const actual = item.tipo === 'PRODUCTO'
          ? (await this.prisma.producto.findFirst({ where: { id: item.id, empresaId: a.empresaId }, select: { stockActual: true } }))?.stockActual
          : (await this.prisma.ingrediente.findFirst({ where: { id: item.id, empresaId: a.empresaId }, select: { stock: true } }))?.stock;
        Object.assign(item, { contado: redondear(cantidad), alContar: redondear(Number(actual ?? item.esperado)), por: a.nombre || `Usuario ${a.id}`, en: new Date().toISOString() });
      }
    });
    const item = vista.items.find((i: any) => i.k === k);
    return { item, resumen: vista.resumen, version: vista.version };
  }

  async enviar(a: ActorConteo, id: string, body: any) {
    this.contador(a);
    await this.preparar();
    const nota = typeof body?.nota === 'string' ? body.nota.trim().slice(0, 500) : '';
    const c = await this.buscar(a, id);
    if (c.estado !== 'ABIERTO') throw new BadRequestException('Este conteo ya se envió');
    if (!(c.datos?.items ?? []).some((i: ItemConteo) => i.contado !== null)) throw new BadRequestException('Cuenta al menos un producto antes de enviar');
    const r = await (this.prisma as any).conteoFisico.updateMany({ where: { id: c.id, version: c.version, estado: 'ABIERTO' }, data: { estado: 'REVISION', datos: { ...c.datos, nota }, version: c.version + 1 } });
    if (!r.count) throw new ConflictException('Alguien cambió el conteo. Actualiza e intenta de nuevo.');
    return { ok: true };
  }

  // Reabre un conteo en revisión para que sigan contando.
  async reabrir(a: ActorConteo, id: string) {
    this.supervisor(a);
    await this.preparar();
    const r = await (this.prisma as any).conteoFisico.updateMany({ where: { id: String(id), ...this.scope(a), estado: 'REVISION' }, data: { estado: 'ABIERTO' } });
    if (!r.count) throw new BadRequestException('Solo se reabre un conteo en revisión');
    return { ok: true };
  }

  async descartar(a: ActorConteo, id: string) {
    this.supervisor(a);
    await this.preparar();
    const r = await (this.prisma as any).conteoFisico.updateMany({ where: { id: String(id), ...this.scope(a), estado: { in: ['ABIERTO', 'REVISION'] } }, data: { estado: 'DESCARTADO', resueltoPor: a.id } });
    if (!r.count) throw new BadRequestException('Este conteo ya está cerrado');
    return { ok: true };
  }

  // Aplica las diferencias como ajustes: existencia actual + (contado − existencia al contar).
  async aplicar(a: ActorConteo, id: string) {
    this.supervisor(a);
    await this.preparar();
    return this.prisma.$transaction(async (tx: any) => {
      const c = await tx.conteoFisico.findFirst({ where: { id: String(id), ...this.scope(a) } });
      if (!c) throw new NotFoundException('No se encontró ese conteo');
      if (c.estado !== 'REVISION' && c.estado !== 'ABIERTO') throw new BadRequestException('Este conteo ya está cerrado');
      const marcado = await tx.conteoFisico.updateMany({ where: { id: c.id, version: c.version, estado: c.estado }, data: { estado: 'APLICADO', resueltoPor: a.id, version: c.version + 1 } });
      if (!marcado.count) throw new ConflictException('Alguien cambió el conteo. Actualiza e intenta de nuevo.');
      const items: ItemConteo[] = c.datos?.items ?? [];
      let ajustes = 0;
      for (const i of items) {
        const d = diferencia(i);
        if (!d || d.cantidad === 0) continue;
        const descripcion = `Conteo físico «${c.nombre}»: contado ${i.contado} ${i.unidad}`;
        if (i.tipo === 'PRODUCTO') {
          const p = await tx.producto.findFirst({ where: { id: i.id, empresaId: a.empresaId }, select: { stockActual: true } });
          if (!p) continue;
          const nuevo = Math.max(0, p.stockActual + Math.round(d.cantidad));
          await tx.producto.update({ where: { id: i.id }, data: { stockActual: nuevo } });
          await tx.movimientoInventario.create({ data: { productoId: i.id, usuarioId: a.id, tipo: 'AJUSTE', cantidadMovida: Math.abs(nuevo - p.stockActual), stockAnterior: p.stockActual, stockNuevo: nuevo, descripcion } });
        } else {
          const ing = await tx.ingrediente.findFirst({ where: { id: i.id, empresaId: a.empresaId }, select: { stock: true } });
          if (!ing) continue;
          const anterior = Number(ing.stock);
          const nuevo = Math.max(0, redondear(anterior + d.cantidad));
          await tx.ingrediente.update({ where: { id: i.id }, data: { stock: nuevo } });
          await tx.movimientoInventario.create({ data: { ingredienteId: i.id, usuarioId: a.id, tipo: 'AJUSTE', cantidadMovida: Math.abs(redondear(nuevo - anterior)), stockAnterior: anterior, stockNuevo: nuevo, descripcion } });
        }
        ajustes++;
      }
      await tx.auditoria.create({ data: { empresaId: a.empresaId, usuarioId: a.id, entidad: 'CONTEO_FISICO', entidadId: null, accion: 'APLICAR', detalle: { conteo: c.id, nombre: c.nombre, ajustes, ...resumenConteo(items) } } });
      return { ok: true, ajustes, resumen: resumenConteo(items) };
    }, { timeout: 30000 });
  }
}
