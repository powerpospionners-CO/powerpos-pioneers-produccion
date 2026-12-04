import { BadRequestException } from '@nestjs/common';
import { CONTROL_DISTRIBUIDOR } from './gestion-pedidos';
export async function validarCodigoReferido(db: any, empresaId: number, codigo: unknown) {
  if (codigo === undefined || codigo === null || (typeof codigo === 'string' && !codigo.trim())) return null;
  if (typeof codigo !== 'string' || !codigo.trim() || codigo.trim().length > 50) throw new BadRequestException('Revisa el código del distribuidor');
  const distribuidor = await db.distribuidor.findFirst({where:{empresaId,activo:true,codigo:{equals:codigo.trim(),mode:'insensitive'},empresa:{activo:true,distribuidoresHabilitado:true}}});
  if (!distribuidor) throw new BadRequestException('El código del distribuidor no está activo en esta empresa');
  const porcentaje=Number(distribuidor.porcentajeComision);
  if(!Number.isFinite(porcentaje)||porcentaje<0||porcentaje>100)throw new BadRequestException('Revisa el porcentaje de comisión del distribuidor');
  return distribuidor;
}
export async function registrarVentaReferida(db:any,empresaId:number,usuarioId:number,venta:any,distribuidor:any) {
  if(!distribuidor)return;
  // Mismo bloqueo de liquidación; la venta y su comisión se confirman juntas.
  await db.$executeRaw`SELECT pg_advisory_xact_lock(73111, ${empresaId}::integer)`;
  const base=Math.round((Number(venta.subtotal)-Number(venta.descuento))*100)/100;
  const porcentaje=Number(distribuidor.porcentajeComision);
  const r=await db.pedidoDistribuidor.create({data:{empresaId,sucursalId:venta.sucursalId,distribuidorId:distribuidor.id,numero:`REF-${venta.id}`,estado:'ENTREGADO',clienteReferencia:venta.cliente?.nombre || 'Cliente referido',total:base,comisionPorcentaje:porcentaje,comisionMonto:Math.round(base*porcentaje)/100,detalles:{create:(venta.detalles||[]).map((d:any)=>({productoId:d.productoId,cantidad:d.cantidad,precioUnitario:d.precioUnitario,subtotal:d.subtotal,presentacionId:d.presentacionId,presentacionNombre:d.presentacionNombre,factorUnidades:d.factorUnidades||1}))}}});
  await db.auditoria.create({data:{empresaId,usuarioId,entidad:CONTROL_DISTRIBUIDOR,entidadId:r.id,accion:'REFERIR_VENTA',detalle:{modalidad:'REFERIDO',pedidoCajaId:venta.id,clienteId:venta.clienteId||null,descuento:Number(venta.descuento),totalAntesDescuento:Number(venta.subtotal),codigoDistribuidor:distribuidor.codigo,origen:'VENTA_REFERIDA'}}});
  return r;
}
