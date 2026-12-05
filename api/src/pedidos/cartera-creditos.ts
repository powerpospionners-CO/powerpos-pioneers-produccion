import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
export async function resumenCreditos(db: any, empresaId: number) {
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const inicio = new Date(`${hoy}T00:00:00-05:00`), fin = new Date(inicio.getTime() + 86400000);
  const where = { empresaId, tipo: 'COBRAR', categoria: 'VENTA', anulada: false, saldo: { gt: 0 }, pedidoId: { not: null }, pedido: { metodoPago: 'CREDITO', estado: { not: 'ANULADO' }, devueltoTotal: false } };
  return db.$transaction(async (tx: any) => {
    const [total, vencidos, vencenHoy] = await Promise.all([{}, { vencimiento: { lt: inicio } }, { vencimiento: { gte: inicio, lt: fin } }].map(extra => tx.cuentaAdministrativa.aggregate({ where: { ...where, ...extra }, _sum: { saldo: true }, _count: { _all: true } })));
    return { fecha: hoy, cantidad: total._count._all, saldo: Number(total._sum.saldo || 0), vencidos: vencidos._count._all, saldoVencido: Number(vencidos._sum.saldo || 0), vencenHoy: vencenHoy._count._all, saldoVenceHoy: Number(vencenHoy._sum.saldo || 0) };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
export async function listarCreditos(db: any, actor: { empresaId: number; rol: string; sucursalId?: number }, pagina = 0) {
  if (!Number.isSafeInteger(pagina) || pagina < 0 || pagina > 10000) throw new BadRequestException('Página inválida');
  const cuentas = await db.cuentaAdministrativa.findMany({ where: { empresaId: actor.empresaId, tipo: 'COBRAR', categoria: 'VENTA', anulada: false, saldo: { gt: 0 }, pedidoId: { not: null }, pedido: { metodoPago: 'CREDITO', estado: { not: 'ANULADO' }, devueltoTotal: false }, ...(actor.rol === 'CAJERO' ? { sucursalId: actor.sucursalId || -1 } : {}) }, include: { pedido: { select: { numero: true, observacion: true, devueltoTotal: true, cliente: { select: { id: true, nombre: true, documento: true } } } }, abonos: true }, orderBy: [{ vencimiento: 'asc' }, { id: 'asc' }], take: 200, skip: pagina * 200 }) || [];
  if (!db.auditoria?.findMany || !cuentas.length) return cuentas;
  const avisos = await db.auditoria.findMany({where:{empresaId:actor.empresaId,entidad:'AVISO_CREDITO_CLIENTE',entidadId:{in:cuentas.map((c:any)=>c.pedidoId)}},orderBy:{id:'desc'},select:{entidadId:true,accion:true}});
  const estados = new Map<number,string>(); for (const a of avisos) if (!estados.has(a.entidadId)) estados.set(a.entidadId,a.accion);
  return cuentas.map((c:any)=>({...c,correoCredito:estados.get(c.pedidoId)||'SIN_AVISO'}));
}
