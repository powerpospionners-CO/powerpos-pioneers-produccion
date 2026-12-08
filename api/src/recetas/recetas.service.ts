import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AjustesService } from '../ajustes/ajustes.service';

// Ficha de receta para cocina: los gramos salen de la receta del producto (inventario) y aquí
// se guardan los pasos, el tiempo, el emplatado y los alérgenos. Se guarda por sede como ajuste.
export type ActorReceta = { id: number; nombre?: string; rol: string; empresaId: number; sucursalId: number };
export type Ficha = { pasos: string[]; tiempoMin: number | null; porciones: number; emplatado: string; alergenos: string; actualizadoPor: string | null; actualizadoEn: string | null };

const VEN = ['ADMIN_EMPRESA', 'GERENTE', 'CAJERO', 'COCINERO'];
const EDITAN = ['ADMIN_EMPRESA', 'GERENTE'];
const FICHA_VACIA: Ficha = { pasos: [], tiempoMin: null, porciones: 1, emplatado: '', alergenos: '', actualizadoPor: null, actualizadoEn: null };
const clave = (productoId: number) => `ficha:${productoId}`;
const texto = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export function validarFicha(body: any): Omit<Ficha, 'actualizadoPor' | 'actualizadoEn'> {
  const pasos = (Array.isArray(body?.pasos) ? body.pasos : []).map((p: unknown) => texto(p, 400)).filter(Boolean);
  if (pasos.length > 40) throw new BadRequestException('La ficha admite hasta 40 pasos');
  const tiempo = body?.tiempoMin === null || body?.tiempoMin === '' || body?.tiempoMin === undefined ? null : Number(body.tiempoMin);
  if (tiempo !== null && (!Number.isInteger(tiempo) || tiempo < 1 || tiempo > 1440)) throw new BadRequestException('El tiempo debe estar entre 1 y 1.440 minutos');
  const porciones = body?.porciones === undefined || body?.porciones === '' ? 1 : Number(body.porciones);
  if (!Number.isInteger(porciones) || porciones < 1 || porciones > 500) throw new BadRequestException('Las porciones deben estar entre 1 y 500');
  return { pasos, tiempoMin: tiempo, porciones, emplatado: texto(body?.emplatado, 1000), alergenos: texto(body?.alergenos, 300) };
}

@Injectable()
export class RecetasService {
  constructor(private readonly prisma: PrismaService, private readonly ajustes: AjustesService) {}

  private ver(a: ActorReceta) { if (!VEN.includes(a.rol)) throw new ForbiddenException('No tienes acceso a las recetas'); }

  private async fichas(a: ActorReceta): Promise<Map<number, Ficha>> {
    try {
      const filas: any[] = await (this.prisma as any).ajusteRegistro.findMany({ where: { empresaId: a.empresaId, sucursalId: a.sucursalId, clave: { startsWith: 'ficha:' } }, select: { clave: true, datos: true }, take: 3000 });
      return new Map(filas.map((f) => [Number(f.clave.slice(6)), { ...FICHA_VACIA, ...f.datos }]));
    } catch (e) {
      if (e?.code === 'P2021') return new Map();
      throw e;
    }
  }

  async listar(a: ActorReceta) {
    this.ver(a);
    const [productos, fichas] = await Promise.all([
      this.prisma.producto.findMany({
        where: { empresaId: a.empresaId, activo: true, esCombo: false },
        select: { id: true, nombre: true, imagen: true, categoria: { select: { nombre: true } }, _count: { select: { ingredientes: true, preparaciones: true } } },
        orderBy: { nombre: 'asc' }, take: 2000,
      }),
      this.fichas(a),
    ]);
    return productos
      .map((p: any) => { const f = fichas.get(p.id); return { id: p.id, nombre: p.nombre, imagen: p.imagen, categoria: p.categoria?.nombre ?? 'Sin categoría', ingredientes: p._count.ingredientes + p._count.preparaciones, pasos: f?.pasos.length ?? 0, tiempoMin: f?.tiempoMin ?? null }; })
      // Solo lo que se prepara: con receta en inventario o con pasos escritos.
      .filter((p) => p.ingredientes > 0 || p.pasos > 0);
  }

  async detalle(a: ActorReceta, productoId: number) {
    this.ver(a);
    const p: any = await this.prisma.producto.findFirst({
      where: { id: productoId, empresaId: a.empresaId },
      select: {
        id: true, nombre: true, imagen: true, descripcion: true, categoria: { select: { nombre: true } },
        ingredientes: { select: { cantidad: true, ingrediente: { select: { id: true, nombre: true, unidad: true } } } },
        preparaciones: { select: { cantidad: true, unidad: true, preparacion: { select: { id: true, nombre: true, ingredientes: { select: { cantidad: true, unidad: true, ingrediente: { select: { nombre: true, unidad: true } } } } } } } },
      },
    });
    if (!p) throw new NotFoundException('No se encontró ese producto');
    const ficha = await this.ajustes.leer<Ficha>(a.empresaId, a.sucursalId, clave(productoId), FICHA_VACIA);
    return {
      id: p.id, nombre: p.nombre, imagen: p.imagen, descripcion: p.descripcion, categoria: p.categoria?.nombre ?? '',
      ingredientes: p.ingredientes.map((i: any) => ({ id: i.ingrediente.id, nombre: i.ingrediente.nombre, cantidad: Number(i.cantidad), unidad: i.ingrediente.unidad }))
        .sort((x: any, y: any) => y.cantidad - x.cantidad),
      preparaciones: p.preparaciones.map((x: any) => ({
        id: x.preparacion.id, nombre: x.preparacion.nombre, cantidad: Number(x.cantidad), unidad: x.unidad,
        ingredientes: x.preparacion.ingredientes.map((i: any) => ({ nombre: i.ingrediente.nombre, cantidad: Number(i.cantidad), unidad: i.unidad || i.ingrediente.unidad })),
      })),
      ficha,
      puedeEditar: EDITAN.includes(a.rol),
    };
  }

  async guardar(a: ActorReceta, productoId: number, body: any) {
    if (!EDITAN.includes(a.rol)) throw new ForbiddenException('Solo el administrador o el gerente editan las recetas');
    const p = await this.prisma.producto.findFirst({ where: { id: productoId, empresaId: a.empresaId }, select: { id: true } });
    if (!p) throw new NotFoundException('No se encontró ese producto');
    const ficha: Ficha = { ...validarFicha(body), actualizadoPor: a.nombre || `Usuario ${a.id}`, actualizadoEn: new Date().toISOString() };
    await this.ajustes.guardar(a.empresaId, a.sucursalId, clave(productoId), ficha, a.id);
    return ficha;
  }
}
