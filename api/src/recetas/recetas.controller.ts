import { Body, Controller, Get, Param, ParseIntPipe, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RecetasService } from './recetas.service';

// Los permisos por rol se validan en el servicio: cocina y caja consultan; administrador y gerente editan.
@UseGuards(JwtAuthGuard)
@Controller('recetas')
export class RecetasController {
  constructor(private readonly recetas: RecetasService) {}

  @Get()
  listar(@Request() r: any) { return this.recetas.listar(r.user); }

  @Get(':productoId')
  detalle(@Request() r: any, @Param('productoId', ParseIntPipe) id: number) { return this.recetas.detalle(r.user, id); }

  @Put(':productoId')
  guardar(@Request() r: any, @Param('productoId', ParseIntPipe) id: number, @Body() b: any) { return this.recetas.guardar(r.user, id, b); }
}
