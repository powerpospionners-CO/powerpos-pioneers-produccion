import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ConteoFisicoService } from './conteo-fisico.service';

// Los permisos por rol se validan en el servicio: cuentan cajeros y cocina; crean y aplican administrador y gerente.
@UseGuards(JwtAuthGuard)
@Controller('inventario/conteos')
export class ConteoFisicoController {
  constructor(private readonly conteos: ConteoFisicoService) {}

  @Get()
  listar(@Request() r: any) { return this.conteos.listar(r.user); }

  @Post()
  crear(@Request() r: any, @Body() b: any) { return this.conteos.crear(r.user, b); }

  @Get(':id')
  detalle(@Request() r: any, @Param('id') id: string) { return this.conteos.detalle(r.user, id); }

  @Post(':id/contar')
  contar(@Request() r: any, @Param('id') id: string, @Body() b: any) { return this.conteos.contar(r.user, id, b); }

  @Post(':id/enviar')
  enviar(@Request() r: any, @Param('id') id: string, @Body() b: any) { return this.conteos.enviar(r.user, id, b); }

  @Post(':id/reabrir')
  reabrir(@Request() r: any, @Param('id') id: string) { return this.conteos.reabrir(r.user, id); }

  @Post(':id/descartar')
  descartar(@Request() r: any, @Param('id') id: string) { return this.conteos.descartar(r.user, id); }

  @Post(':id/aplicar')
  aplicar(@Request() r: any, @Param('id') id: string) { return this.conteos.aplicar(r.user, id); }
}
