import { ExistenciasReferenciasService } from './existencias-referencias.service';
import { BadRequestException, Injectable, Optional, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class ReferenciasService {
  constructor(private readonly prisma: PrismaService, @Optional() private readonly existencias?: ExistenciasReferenciasService) {}
  async imagenes(empresaId: number, ids: number[]): Promise<Map<number, string | null>> {
    const mapa = new Map<number, string | null>();
    if (!ids.length) return mapa;
    const eventos = await this.prisma.auditoria.findMany({ where: { empresaId, entidad: 'IMAGEN_REFERENCIA', entidadId: { in: ids } }, orderBy: { id: 'asc' }, select: { entidadId: true, detalle: true } });
    for (const e of eventos) if (e.entidadId !== null) {
      const imagen = (e.detalle as any)?.imagen;
      mapa.set(e.entidadId, typeof imagen === 'string' ? imagen : null);
    }
    return mapa;
  }
  async listar(empresaId: number, productoId: number) {
    if (!Number.isSafeInteger(productoId) || productoId < 1) throw new BadRequestException('Producto inválido');
    const producto = await this.prisma.producto.findFirst({ where: { id: productoId, empresaId, activo: true }, select: { id: true } });
    if (!producto) throw new NotFoundException('Producto no encontrado');
    const referencias = await this.prisma.productoCodigoBarras.findMany({ where: { empresaId, productoId }, select: { id: true, sabor: true }, orderBy: { id: 'asc' } });
    const imagenes = await this.imagenes(empresaId, referencias.map(r => r.id));
    const saldos = this.existencias ? await this.existencias.leer(empresaId) : [];
    return referencias.map(r => { const saldo = saldos.find(x => x.referenciaId === r.id); return { ...r, imagen: imagenes.get(r.id) || null, cantidad: saldo?.cantidad ?? null, reservada: saldo?.reservada || 0, stockActual: saldo ? Math.max(0, saldo.cantidad - saldo.reservada) : 0 }; });
  }
  async imagen(empresaId: number, productoId: number, referenciaId: number, imagen: string | null, usuarioId: number) {
    if (![productoId, referenciaId].every(id => Number.isSafeInteger(id) && id > 0)) throw new BadRequestException('Referencia inválida');
    return this.prisma.$transaction(async tx => {
      const referencia = await tx.productoCodigoBarras.findFirst({ where: { id: referenciaId, productoId, empresaId, producto: { empresaId, activo: true } }, select: { id: true } });
      if (!referencia) throw new NotFoundException('La referencia no pertenece a este producto');
      await tx.auditoria.create({ data: { empresaId, usuarioId, entidad: 'IMAGEN_REFERENCIA', entidadId: referenciaId, accion: 'ACTUALIZAR', detalle: { productoId, imagen } } });
      return { imagen };
    });
  }
}
