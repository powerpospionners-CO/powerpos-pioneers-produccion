import { Body, Controller, Get, Put, Query, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { DuenoService } from './dueno.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN_EMPRESA', 'GERENTE')
@Controller('dueno')
export class DuenoController {
  constructor(private readonly dueno: DuenoService) {}

  @Get('resumen')
  resumen(@Request() req: any, @Query('fecha') fecha?: string) {
    return this.dueno.resumen(req.user, fecha);
  }

  @Get('clientes-inactivos')
  clientesInactivos(@Request() req: any, @Query('dias') dias?: string) {
    return this.dueno.clientesInactivos(req.user, dias);
  }

  @Get('pronostico')
  pronostico(@Request() req: any, @Query('dias') dias?: string) {
    return this.dueno.pronostico(req.user, dias);
  }

  @Get('metas')
  metas(@Request() req: any, @Query('mes') mes?: string) {
    return this.dueno.metas(req.user, mes);
  }

  @Roles('ADMIN_EMPRESA')
  @Put('metas')
  guardarMetas(@Request() req: any, @Body() cuerpo: any) {
    return this.dueno.guardarMetas(req.user, cuerpo);
  }

  @Get('control')
  control(@Request() req: any, @Query('desde') desde: string, @Query('hasta') hasta: string) {
    return this.dueno.control(req.user, desde, hasta);
  }

  @Get('tiempos-cocina')
  tiemposCocina(@Request() req: any, @Query('dias') dias?: string, @Query('limite') limite?: string) {
    return this.dueno.tiemposCocina(req.user, dias, limite);
  }

  @Get('ranking')
  ranking(@Request() req: any, @Query('dias') dias?: string) {
    return this.dueno.ranking(req.user, dias);
  }
}
