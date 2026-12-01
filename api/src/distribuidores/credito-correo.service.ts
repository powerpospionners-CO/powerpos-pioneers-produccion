import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../prisma/prisma.service';
import { NotificacionesService } from '../notificaciones/notificaciones.service';
export const AVISO_CREDITO = 'AVISO_CREDITO_CLIENTE';
@Injectable()
export class CreditoCorreoService {
  private procesando = false;
  private logger = new Logger(CreditoCorreoService.name);
  constructor(private prisma: PrismaService, private correo: NotificacionesService) {}
  encolar(tx: any, actor: any, venta: any, clienteId: number, vencimiento: string) {
    return tx.auditoria.create({data:{empresaId:actor.empresaId,usuarioId:actor.id,entidad:AVISO_CREDITO,entidadId:venta.id,accion:'PENDIENTE',detalle:{clienteId,numero:venta.numero,total:Number(venta.total),saldo:Number(venta.cuentaCredito?.saldo||0),vencimiento}}});
  }
  @Cron('*/30 * * * * *')
  async procesar() {
    if (this.procesando || process.env.BACKGROUND_JOBS_ENABLED === 'false') return;
    this.procesando=true;
    try { await this.prisma.enCadaSede(()=>this.procesarSede(), 'AVISOS_CREDITO'); }
    catch { this.logger.warn('No se completó la revisión de avisos de crédito'); }
    finally { this.procesando=false; }
  }
  async procesarSede() {
    const trabajos=await this.prisma.auditoria.findMany({where:{entidad:AVISO_CREDITO,accion:'PENDIENTE'},orderBy:{id:'asc'},take:10});
    for (const trabajo of trabajos) {
      const reclamado=await this.prisma.auditoria.updateMany({where:{id:trabajo.id,empresaId:trabajo.empresaId,entidad:AVISO_CREDITO,accion:'PENDIENTE'},data:{accion:'ENVIANDO'}});
      if (reclamado.count!==1) continue;
      let estado='REVISAR';
      try {
        const d=trabajo.detalle as any;
        const venta=await this.prisma.pedido.findFirst({where:{id:trabajo.entidadId!,clienteId:d.clienteId,sucursal:{empresaId:trabajo.empresaId!}},include:{cliente:true,detalles:{include:{producto:{select:{nombre:true}}}}}});
        const empresa=await this.prisma.empresa.findUnique({where:{id:trabajo.empresaId!},select:{nombre:true}});
        const email=venta?.cliente?.email?.trim();
        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) estado='SIN_CORREO';
        else if (venta && empresa && venta.estado!=='ANULADO') {
          const pesos=(n:number)=>new Intl.NumberFormat('es-CO',{style:'currency',currency:'COP',maximumFractionDigits:2}).format(n);
          const productos=venta.detalles.map(x=>`${x.cantidad} × ${x.producto.nombre}`).join('; ');
          const mensaje=`Cliente: ${venta.cliente!.nombre}. Venta: ${d.numero}. Productos: ${productos}. Total: ${pesos(d.total)}. Abono inicial: ${pesos(d.total-d.saldo)}. Saldo al registrar el crédito: ${pesos(d.saldo)}. Vencimiento: ${d.vencimiento}. ${venta.observacion||''}`;
          estado=await this.correo.enviarAvisoCredito(email,empresa.nombre,mensaje)?'ENVIADO':'REVISAR';
        }
      } catch { estado='REVISAR'; }
      await this.prisma.auditoria.updateMany({where:{id:trabajo.id,accion:'ENVIANDO'},data:{accion:estado}});
    }
  }
}
