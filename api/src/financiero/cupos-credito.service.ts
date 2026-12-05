import { BadRequestException, ConflictException, Injectable, NotFoundException, Controller, Get, Patch, Param, Body, Request, UseGuards, Header } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AjustesService } from '../ajustes/ajustes.service';
import { Prisma } from '@prisma/client';
export type Cupo = { configurado: boolean; cupo: number | null; plazoDias: number | null; bloqueado: boolean; version: number };
export const CUPO_LIBRE: Cupo = { configurado: false, cupo: null, plazoDias: null, bloqueado: false, version: 0 };
export const claveCupo = (id: number) => `CREDITO_CLIENTE:${id}`;
export function validarCupo(c: Cupo, saldo: number, nuevo: number, dias: number) {
  if (c.bloqueado) throw new BadRequestException('Este cliente tiene suspendidas las nuevas ventas a crédito');
  if (c.plazoDias !== null && dias > c.plazoDias) throw new BadRequestException(`El plazo autorizado para este cliente es de ${c.plazoDias} días`);
  if (c.cupo !== null && Math.round(saldo * 100) + Math.round(nuevo * 100) > Math.round(c.cupo * 100)) throw new BadRequestException('El saldo del cliente más esta venta supera su cupo de crédito. Revisa los abonos o el cupo autorizado.');
}
export async function validarCupoEnTransaccion(db: any, empresaId: number, sucursalId: number, clienteId: number, nuevo: number, dias: number) {
  try { return await validarCupoBloqueado(db, empresaId, sucursalId, clienteId, nuevo, dias); }
  catch (error: any) {
    // MariaDB puede abortar una lectura bloqueante si la transacción inició
    // antes del crédito concurrente. Nunca continuar con un saldo antiguo.
    if (error?.code === 'P2010' && String(error?.meta?.code) === '1020') throw new ConflictException('Otro proceso actualizó la cartera de este cliente. Actualiza y vuelve a confirmar la venta. Esta solicitud no se registró.');
    throw error;
  }
}
async function validarCupoBloqueado(db: any, empresaId: number, sucursalId: number, clienteId: number, nuevo: number, dias: number) {
  // La configuración y las ventas comparten el bloqueo del cliente. La lectura bloqueante
  // de cartera usa el saldo actual aun bajo RepeatableRead y evita exceder el cupo en paralelo.
  const cliente = await db.$queryRaw`SELECT id FROM clientes WHERE id = ${clienteId} AND "empresaId" = ${empresaId} FOR UPDATE`;
  if (!cliente.length) throw new NotFoundException('Cliente no encontrado');
  const ajustes: { datos: unknown }[] = await db.$queryRaw`SELECT datos FROM ajustes_registros WHERE "empresaId" = ${empresaId} AND "sucursalId" = ${sucursalId} AND clave = ${claveCupo(clienteId)} FOR UPDATE`;
  const datos = typeof ajustes[0]?.datos === 'string' ? JSON.parse(ajustes[0].datos) : ajustes[0]?.datos;
  const c: Cupo = { ...CUPO_LIBRE, ...(datos as Partial<Cupo> || {}) };
  // Dos lecturas bloqueantes independientes evitan que MariaDB combine una
  // versión anterior de pedidos con saldos actuales al resolver un JOIN.
  // clienteId es globalmente único y su pertenencia ya se verificó al bloquearlo.
  const pedidos: { id: number }[] = await db.$queryRaw`SELECT id FROM pedidos WHERE "clienteId" = ${clienteId} AND "metodoPago" = 'CREDITO' AND estado <> 'ANULADO' AND "devueltoTotal" = false ORDER BY id FOR UPDATE`;
  const filas: { saldo: unknown }[] = pedidos.length ? await db.$queryRaw(Prisma.sql`SELECT id, saldo FROM cuentas_administrativas WHERE "empresaId" = ${empresaId} AND "pedidoId" IN (${Prisma.join(pedidos.map(p => p.id))}) AND tipo = 'COBRAR' AND categoria = 'VENTA' AND anulada = false AND saldo > 0 ORDER BY id FOR UPDATE`) : [];
  validarCupo(c, filas.reduce((s, f) => s + Number(f.saldo), 0), nuevo, dias);
}
@Injectable()
export class CuposCreditoService {
  constructor(private readonly prisma: PrismaService, private readonly ajustes: AjustesService) {}
  private async cliente(empresaId: number, id: number) { if (!Number.isSafeInteger(id) || !await this.prisma.cliente.findFirst({ where: { id, empresaId } })) throw new NotFoundException('Cliente no encontrado'); }
  async leer(a: any, id: number) { await this.cliente(a.empresaId, id); return this.ajustes.leer(a.empresaId, a.sucursalId, claveCupo(id), CUPO_LIBRE); }
  async guardar(a: any, id: number, d: any) {
    await this.cliente(a.empresaId, id);
    if (d?.revisado !== true || !Number.isSafeInteger(a.sucursalId) || a.sucursalId < 1) throw new BadRequestException('Confirma la revisión de los límites y selecciona una sede');
    const cupo = d?.cupo === null ? null : Number(d?.cupo), plazoDias = d?.plazoDias === null ? null : Number(d?.plazoDias);
    if (typeof d.bloqueado !== 'boolean' || !Number.isSafeInteger(d.version) || d.version < 0 || (cupo !== null && (!/^\d+(\.\d{1,2})?$/.test(String(d.cupo)) || !Number.isFinite(cupo) || cupo < 0 || cupo > 999999999)) || (plazoDias !== null && (!Number.isSafeInteger(plazoDias) || plazoDias < 1 || plazoDias > 365))) throw new BadRequestException('Revisa el cupo en pesos, plazo (1 a 365 días) y versión');
    if (typeof d.motivo !== 'string' || d.motivo.trim().length < 5 || d.motivo.length > 500) throw new BadRequestException('Registra el motivo de la autorización');
    await this.ajustes.preparar();
    return this.prisma.$transaction(async tx => {
      await tx.$queryRaw`SELECT id FROM clientes WHERE id = ${id} AND "empresaId" = ${a.empresaId} FOR UPDATE`;
      const where = { empresaId_sucursalId_clave: { empresaId: a.empresaId, sucursalId: a.sucursalId, clave: claveCupo(id) } };
      const previo = await tx.ajusteRegistro.findUnique({ where });
      if (Number((previo?.datos as any)?.version || 0) !== d.version) throw new ConflictException('El cupo cambió; actualiza antes de guardar');
      const datos: Cupo = { configurado: true, cupo, plazoDias, bloqueado: d.bloqueado, version: d.version + 1 };
      await tx.ajusteRegistro.upsert({ where, create: { id: randomUUID(), empresaId: a.empresaId, sucursalId: a.sucursalId, clave: claveCupo(id), datos, usuarioId: a.id }, update: { datos, usuarioId: a.id } });
      await tx.auditoria.create({ data: { empresaId: a.empresaId, usuarioId: a.id, entidad: 'CUPO_CREDITO_CLIENTE', entidadId: id, accion: 'ACTUALIZAR', detalle: { anterior: previo?.datos || null, actual: datos, motivo: d.motivo.trim(), sucursalId: a.sucursalId } } });
      return datos;
    });
  }
}

@Controller('financiero/creditos/clientes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN_EMPRESA', 'GERENTE')
export class CuposCreditoController {
  constructor(private readonly service: CuposCreditoService) {}
  @Get(':id/limite') @Header('Cache-Control', 'no-store, private') leer(@Request() r: any, @Param('id') id: string) { return this.service.leer(r.user, Number(id)); }
  @Patch(':id/limite') @Roles('ADMIN_EMPRESA') guardar(@Request() r: any, @Param('id') id: string, @Body() d: any) { return this.service.guardar(r.user, Number(id), d); }
}
