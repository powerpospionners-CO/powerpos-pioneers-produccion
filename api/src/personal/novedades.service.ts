import { BadRequestException, Injectable, Controller, Get, Post, Param, Body, Request, UseGuards, Header } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { PersonalStore, ActorPersonal } from './personal.store';
import { fecha, texto } from './personal.reglas';

export function validarNovedad(d: any) {
  if (!['VACACIONES', 'INCAPACIDAD', 'PERMISO', 'HORAS_EXTRA', 'OTRO'].includes(d?.tipo)) throw new BadRequestException('Selecciona el tipo de novedad');
  const desde = fecha(d.desde), hasta = fecha(d.hasta);
  if (hasta < desde || Date.parse(hasta) - Date.parse(desde) > 366 * 86400000) throw new BadRequestException('Revisa el rango de fechas (máximo un año)');
  const horas = d.tipo === 'HORAS_EXTRA' ? Number(d.horas) : null;
  if (horas !== null && (!/^\d+(\.\d{1,2})?$/.test(String(d.horas)) || !Number.isFinite(horas) || horas <= 0 || horas > 240)) throw new BadRequestException('Indica hasta 240 horas y dos decimales');
  if (d.revisado !== true) throw new BadRequestException('Confirma la revisión de la novedad');
  if (typeof d.clave !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(d.clave)) throw new BadRequestException('Identificador de solicitud inválido');
  return { tipo: d.tipo as string, desde, hasta, horas, observacion: texto(d.observacion, 'observación', 1200), revisado: true };
}

@Injectable()
export class NovedadesService {
  constructor(private readonly store: PersonalStore) {}
  async listar(a: ActorPersonal) { await this.store.preparar(); return this.store.listar(a, 'NOVEDAD'); }
  async anular(a: ActorPersonal, id: string, motivo: unknown) {
    const razon = texto(motivo, 'motivo de anulación', 500);
    await this.store.preparar();
    return this.store.prisma.$transaction(async tx => {
      await this.store.bloquear(a, id, tx);
      const r = await this.store.obtener(a, id, 'NOVEDAD', tx);
      if (r.estado === 'ANULADA') return r;
      const nuevo = await this.store.actualizar(a, r, { ...r.datos, anulacion: { motivo: razon, fecha: new Date().toISOString(), usuarioId: a.id } }, 'ANULADA', tx);
      await this.store.evento(a, id, 'NOVEDAD_ANULADA', {}, tx);
      return nuevo;
    });
  }
  async guardar(a: ActorPersonal, d: any) {
    const datos = validarNovedad(d);
    if (typeof d.empleadoId !== 'string' || d.empleadoId.length > 36 || !d.empleadoId.length) throw new BadRequestException('Selecciona un empleado');
    await this.store.preparar();
    return this.store.prisma.$transaction(async tx => {
      // Bloquear antes de la primera lectura consistente también protege el
      // reintento concurrente bajo RepeatableRead de MySQL.
      await this.store.bloquear(a, d.empleadoId, tx);
      const empleado = await this.store.obtener(a, d.empleadoId, 'EMPLEADO', tx);
      const anterior = await tx.personalRegistro.findFirst({ where: { ...this.store.scope(a), tipo: 'NOVEDAD', llave: d.clave } });
      if (anterior) {
        const abierto = this.store.abrir(anterior);
        if (abierto.referenciaId !== empleado.id || JSON.stringify(abierto.datos.novedad) !== JSON.stringify(datos)) throw new BadRequestException('La solicitud ya se utilizó con otros datos');
        return abierto;
      }
      const r = await this.store.crear(a, 'NOVEDAD', { empleadoId: empleado.id, nombre: empleado.datos.nombre, novedad: datos }, { referenciaId: empleado.id, llave: d.clave, estado: 'REGISTRADA' }, tx);
      await this.store.evento(a, r.id, 'NOVEDAD_REGISTRADA', { tipo: datos.tipo }, tx);
      return r;
    });
  }
}

@Controller('personal/novedades')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN_EMPRESA')
export class NovedadesController {
  constructor(private readonly service: NovedadesService) {}
  @Get() @Header('Cache-Control', 'no-store, private') listar(@Request() r: any) { return this.service.listar(r.user); }
  @Post() guardar(@Request() r: any, @Body() d: any) { return this.service.guardar(r.user, d); }
  @Post(':id/anular') anular(@Request() r: any, @Param('id') id: string, @Body() d: any) { return this.service.anular(r.user, id, d?.motivo); }
}
