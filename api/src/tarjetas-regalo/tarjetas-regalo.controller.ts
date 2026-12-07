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

  @Get(':codigo')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  consultar(@Request() req: any, @Param('codigo') codigo: string) { return this.tarjetas.consultar(req.user, codigo); }

  @Post(':codigo/anular')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  anular(@Request() req: any, @Param('codigo') codigo: string, @Body() body: any) { return this.tarjetas.anular(req.user, codigo, body?.motivo); }
}
