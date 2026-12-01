import { BadRequestException } from '@nestjs/common';
export async function listarCreditos(db: any, actor: { empresaId: number; rol: string; sucursalId?: number }, pagina = 0) {
  if (!Number.isSafeInteger(pagina) || pagina < 0 || pagina > 10000) throw new BadRequestException('Página inválida');
  const cuentas = await db.cuentaAdministrativa.findMany({ where: { empresaId: actor.empresaId, tipo: 'COBRAR', categoria: 'VENTA', anulada: false, saldo: { gt: 0 }, pedidoId: { not: null }, pedido: { metodoPago: 'CREDITO', estado: { not: 'ANULADO' }, devueltoTotal: false }, ...(actor.rol === 'CAJERO' ? { sucursalId: actor.sucursalId || -1 } : {}) }, include: { pedido: { select: { numero: true, observacion: true, devueltoTotal: true, cliente: { select: { nombre: true, documento: true } } } }, abonos: true }, orderBy: [{ vencimiento: 'asc' }, { id: 'asc' }], take: 200, skip: pagina * 200 }) || [];
  if (!db.auditoria?.findMany || !cuentas.length) return cuentas;
  const avisos = await db.auditoria.findMany({where:{empresaId:actor.empresaId,entidad:'AVISO_CREDITO_CLIENTE',entidadId:{in:cuentas.map((c:any)=>c.pedidoId)}},orderBy:{id:'desc'},select:{entidadId:true,accion:true}});
  const estados = new Map<number,string>(); for (const a of avisos) if (!estados.has(a.entidadId)) estados.set(a.entidadId,a.accion);
  return cuentas.map((c:any)=>({...c,correoCredito:estados.get(c.pedidoId)||'SIN_AVISO'}));
}
