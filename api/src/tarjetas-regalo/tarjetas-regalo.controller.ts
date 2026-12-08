import { Body, Controller, Get, Param, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { TarjetasRegaloService } from './tarjetas-regalo.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('tarjetas-regalo')
export class TarjetasRegaloController {
  constructor(private readonly tarjetas: TarjetasRegaloService) {}

  @Get()
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  listar(@Request() req: any) { return this.tarjetas.listar(req.user); }

  @Post()
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  emitir(@Request() req: any, @Body() body: any) { return this.tarjetas.emitir(req.user, body); }

  // Lotes de tarjetas impresas (antes de ':codigo' para que no se confundan con un código).
  @Get('lotes')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  lotes(@Request() req: any) { return this.tarjetas.lotes(req.user); }

  @Post('lotes')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  crearLote(@Request() req: any, @Body() body: any) { return this.tarjetas.crearLote(req.user, body); }

  @Get('lotes/:id')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  lote(@Request() req: any, @Param('id') id: string) { return this.tarjetas.lote(req.user, id); }

  @Get(':codigo')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  consultar(@Request() req: any, @Param('codigo') codigo: string) { return this.tarjetas.consultar(req.user, codigo); }

  @Post(':codigo/anular')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  anular(@Request() req: any, @Param('codigo') codigo: string, @Body() body: any) { return this.tarjetas.anular(req.user, codigo, body?.motivo); }

  @Post(':codigo/activar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  activar(@Request() req: any, @Param('codigo') codigo: string, @Body() body: any) { return this.tarjetas.activar(req.user, codigo, body); }

  @Post(':codigo/bloquear')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  bloquear(@Request() req: any, @Param('codigo') codigo: string, @Body() body: any) { return this.tarjetas.bloquear(req.user, codigo, body?.motivo); }

  @Post(':codigo/desbloquear')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  desbloquear(@Request() req: any, @Param('codigo') codigo: string) { return this.tarjetas.desbloquear(req.user, codigo); }
}
