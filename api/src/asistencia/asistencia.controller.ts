import { Body, CanActivate, Controller, Delete, ExecutionContext, ForbiddenException, Get, HttpException, Injectable, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LimitePublico, LimitePublicoGuard } from '../tienda/limite-publico.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AsistenciaService } from './asistencia.service';

// Un PIN mal escrito o una marca repetida son parte normal de marcar: se responden con 200 y
// { ok: false, mensaje } para que el navegador no los muestre como errores en la consola.
const ESPERADOS = [400, 403, 409, 429];
export async function resultadoMarca<T>(fn: () => Promise<T>): Promise<T | { ok: false; mensaje: string }> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof HttpException && ESPERADOS.includes(e.getStatus())) {
      const r: any = e.getResponse();
      const m = typeof r === 'string' ? r : r?.message;
      return { ok: false, mensaje: Array.isArray(m) ? m.join('. ') : String(m || e.message) };
    }
    throw e;
  }
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('asistencia')
export class AsistenciaController {
  constructor(private readonly asistencia: AsistenciaService) {}

  // Cualquier persona de la sede marca con su PIN desde el equipo del local.
  @Post('marcar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  marcar(@Request() r: any, @Body() b: any) { return resultadoMarca(() => this.asistencia.marcar(r.user, b)); }

  @Get('personas')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  personas(@Request() r: any) { return this.asistencia.personas(r.user); }

  @Post('personas')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  agregarPersona(@Request() r: any, @Body() b: any) { return this.asistencia.agregarPersona(r.user, b); }

  @Post('personas/:id/retirar')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  retirarPersona(@Request() r: any, @Param('id') id: string) { return this.asistencia.retirarPersona(r.user, id); }

  @Post('personas/:id/pin')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  pin(@Request() r: any, @Param('id') id: string, @Body() b: any) { return this.asistencia.asignarPin(r.user, id, b); }

  @Get('turnos')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  turnos(@Request() r: any, @Query('desde') desde: string, @Query('hasta') hasta: string) { return this.asistencia.turnos(r.user, desde, hasta); }

  @Post('turnos')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  crearTurno(@Request() r: any, @Body() b: any) { return this.asistencia.crearTurno(r.user, b); }

  @Post('turnos/copiar')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  copiar(@Request() r: any, @Body() b: any) { return this.asistencia.copiarSemana(r.user, b); }

  @Delete('turnos/:id')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  eliminarTurno(@Request() r: any, @Param('id') id: string) { return this.asistencia.eliminarTurno(r.user, id); }

  @Get('hoy')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  hoy(@Request() r: any) { return this.asistencia.hoy(r.user); }

  @Get('reporte')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  reporte(@Request() r: any, @Query('desde') desde: string, @Query('hasta') hasta: string) { return this.asistencia.reporte(r.user, desde, hasta); }

  @Get('productividad')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  productividad(@Request() r: any, @Query('desde') desde: string, @Query('hasta') hasta: string) { return this.asistencia.productividad(r.user, desde, hasta); }

  @Get('sugerencia')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  sugerencia(@Request() r: any, @Query('semana') semana: string) { return this.asistencia.sugerencia(r.user, semana); }

  @Post('costos')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  costos(@Request() r: any, @Body() b: any) { return this.asistencia.configurarCostos(r.user, b); }

  @Get('qr')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  qr(@Request() r: any) { return this.asistencia.qr(r.user); }

  @Post('qr')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  configurarQr(@Request() r: any, @Body() b: any) { return this.asistencia.configurarQr(r.user, b); }

  @Post('marcas')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  registrarMarca(@Request() r: any, @Body() b: any) { return this.asistencia.registrarMarca(r.user, b); }

  @Patch('marcas/:id')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  corregirMarca(@Request() r: any, @Param('id') id: string, @Body() b: any) { return this.asistencia.corregirMarca(r.user, id, b); }
}

// Rutas públicas del QR de marcación: la sede sale de la ruta; la prueba de estar en el local es el código del QR.
@Injectable()
export class MarcacionPublicaGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(c: ExecutionContext) {
    const r = c.switchToHttp().getRequest();
    const empresaId = Number(r.params.empresa), sucursalId = Number(r.params.sede);
    if (!Number.isSafeInteger(empresaId) || empresaId < 1 || !Number.isSafeInteger(sucursalId) || sucursalId < 1) throw new ForbiddenException('Enlace no válido');
    r.res?.set?.({ 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex, nofollow' });
    await this.prisma.estadoAislamiento();
    r.sedeContext = this.prisma.aislamientoActivo ? await this.prisma.contexto(empresaId, sucursalId) : 'CONTROL';
    r.actorMarcacion = { id: 0, rol: 'QR', empresaId, sucursalId };
    return true;
  }
}

@Controller('marcacion/:empresa/:sede')
@UseGuards(LimitePublicoGuard, MarcacionPublicaGuard)
export class MarcacionPublicaController {
  constructor(private readonly asistencia: AsistenciaService) {}

  @Get()
  @LimitePublico('marcacion-ver', 60)
  estado(@Request() r: any, @Query('c') codigo: string) { return this.asistencia.estadoQr(r.actorMarcacion, codigo); }

  @Post()
  @LimitePublico('marcacion', 20)
  marcar(@Request() r: any, @Body() b: any) {
    return resultadoMarca(() => this.asistencia.marcarConQr(r.actorMarcacion, b, { ip: String(r.ip || ''), agente: String(r.headers?.['user-agent'] || '') }));
  }
}
