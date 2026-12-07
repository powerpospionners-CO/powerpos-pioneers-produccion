import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AsistenciaService } from './asistencia.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('asistencia')
export class AsistenciaController {
  constructor(private readonly asistencia: AsistenciaService) {}

  // Cualquier persona de la sede marca con su PIN desde el equipo del local.
  @Post('marcar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  marcar(@Request() r: any, @Body() b: any) { return this.asistencia.marcar(r.user, b); }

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

  @Post('marcas')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  registrarMarca(@Request() r: any, @Body() b: any) { return this.asistencia.registrarMarca(r.user, b); }

  @Patch('marcas/:id')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  corregirMarca(@Request() r: any, @Param('id') id: string, @Body() b: any) { return this.asistencia.corregirMarca(r.user, id, b); }
}
