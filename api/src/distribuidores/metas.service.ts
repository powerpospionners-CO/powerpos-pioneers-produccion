import { BadRequestException, Controller, Get, Patch, Param, Query, Body, Request, Header, UseGuards, Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AjustesService } from '../ajustes/ajustes.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { gestionPedidos } from './gestion-pedidos';
import { rangoMes, resumirVentasDistribuidores } from './resumen-ventas';
export function mesMeta(mes: unknown) { if (typeof mes !== 'string' || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(mes)) throw new BadRequestException('Selecciona un mes válido'); return mes; }
@Injectable()
export class MetasService {
  constructor(private readonly prisma: PrismaService, private readonly ajustes: AjustesService) {}
  private async destino(a: any, id: number) {
    if (!Number.isSafeInteger(id) || (a.rol === 'DISTRIBUIDOR' && a.distribuidorId !== id)) throw new ForbiddenException('No tienes acceso a esta meta');
    const d = await this.prisma.distribuidor.findFirst({ where: { id, empresaId: a.empresaId, sucursalId: a.sucursalId } });
    if (!d) throw new NotFoundException('Selecciona la sede del distribuidor');
    return d;
  }
  async leer(a: any, id: number, mes: unknown) { await this.destino(a, id); const periodo = mesMeta(mes); return this.ajustes.leer(a.empresaId, a.sucursalId, `META_DIST:${id}:${periodo}`, { mes: periodo, monto: 0, version: 0 }); }
  // Avance de la meta: ventas entregadas en el mes, calculadas en el servidor con los mismos criterios del administrador.
  async avance(a: any, id: number, mes: unknown) {
    const periodo = mesMeta(mes);
    const meta: any = await this.leer(a, id, periodo);
    const { desde, hasta } = rangoMes(periodo);
    // Un pedido se entrega después de crearse: basta con los creados hasta 90 días antes del mes.
    const registros = await this.prisma.pedidoDistribuidor.findMany({
      where: { empresaId: a.empresaId, distribuidorId: id, estado: { not: 'ANULADO' }, creadoEn: { gte: new Date(desde.getTime() - 90 * 86400000), lt: hasta } },
      select: { id: true, distribuidorId: true, estado: true, total: true, comisionMonto: true, liquidacionId: true, creadoEn: true },
    });
    const r = resumirVentasDistribuidores(await gestionPedidos(this.prisma, a.empresaId, registros), periodo)[0];
    return { mes: periodo, meta: Number(meta?.monto || 0), ventas: r?.ventasEntregadas ?? 0, cantidad: r?.cantidadVentas ?? 0 };
  }
  async guardar(a: any, id: number, d: any) {
    await this.destino(a, id);
    const mes = mesMeta(d?.mes), monto = Number(d?.monto);
    if (!/^\d+(\.\d{1,2})?$/.test(String(d?.monto)) || !Number.isFinite(monto) || monto < 0 || monto > 999999999 || !Number.isSafeInteger(d.version) || d.version < 0) throw new BadRequestException('Revisa la meta en pesos y la versión');
    await this.ajustes.preparar();
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM distribuidores WHERE id = ${id} AND "empresaId" = ${a.empresaId} FOR UPDATE`;
      const clave = `META_DIST:${id}:${mes}`, where = { empresaId_sucursalId_clave: { empresaId: a.empresaId, sucursalId: a.sucursalId, clave } };
      const anterior = await tx.ajusteRegistro.findUnique({ where });
      if (Number((anterior?.datos as any)?.version || 0) !== d.version) throw new BadRequestException('La meta cambió; consulta de nuevo antes de guardarla');
      const datos = { mes, monto, version: d.version + 1 };
      await tx.ajusteRegistro.upsert({ where, create: { id: randomUUID(), empresaId: a.empresaId, sucursalId: a.sucursalId, clave, datos, usuarioId: a.id }, update: { datos, usuarioId: a.id } });
      await tx.auditoria.create({ data: { empresaId: a.empresaId, usuarioId: a.id, entidad: 'META_DISTRIBUIDOR', entidadId: id, accion: 'ACTUALIZAR', detalle: { anterior: anterior?.datos || null, actual: datos } } });
      return datos;
    });
  }
}
@Controller('distribuidores/metas')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN_EMPRESA', 'GERENTE', 'DISTRIBUIDOR')
export class MetasController {
  constructor(private readonly service: MetasService) {}
  @Get(':id') @Header('Cache-Control', 'no-store, private') leer(@Request() r: any, @Param('id') id: string, @Query('mes') mes: string) { return this.service.leer(r.user, Number(id), mes); }
  @Get(':id/avance') @Header('Cache-Control', 'no-store, private') avance(@Request() r: any, @Param('id') id: string, @Query('mes') mes: string) { return this.service.avance(r.user, Number(id), mes); }
  @Patch(':id') @Roles('ADMIN_EMPRESA') guardar(@Request() r: any, @Param('id') id: string, @Body() d: any) { return this.service.guardar(r.user, Number(id), d); }
}
