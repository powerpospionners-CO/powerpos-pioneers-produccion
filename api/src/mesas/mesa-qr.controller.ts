import { Body, CanActivate, Controller, ExecutionContext, ForbiddenException, Get, Injectable, Param, Post, Query, Request, UseGuards } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LimitePublico, LimitePublicoGuard } from '../tienda/limite-publico.guard';
import { MesaQrService } from './mesa-qr.service';

// Rutas públicas del QR de cada mesa: eligen la base de la sede sin sesión.
@Injectable()
export class MesaPublicaGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}
  async canActivate(c: ExecutionContext) {
    const r = c.switchToHttp().getRequest();
    const empresaId = Number(r.params.empresa), sucursalId = Number(r.params.sede);
    if (!Number.isSafeInteger(empresaId) || empresaId < 1 || !Number.isSafeInteger(sucursalId) || sucursalId < 1) throw new ForbiddenException('Enlace no válido');
    r.res?.set?.({ 'Cache-Control': 'no-store, private', 'X-Robots-Tag': 'noindex, nofollow' });
    await this.prisma.estadoAislamiento();
    r.sedeContext = this.prisma.aislamientoActivo ? await this.prisma.contexto(empresaId, sucursalId) : 'CONTROL';
    r.mesaPublica = { empresaId, sucursalId };
    return true;
  }
}

@Controller('mesa-qr/:empresa/:sede/:mesa')
@UseGuards(LimitePublicoGuard, MesaPublicaGuard)
export class MesaQrPublicaController {
  constructor(private readonly qr: MesaQrService) {}

  @Get()
  @LimitePublico('mesa-qr-menu', 60)
  menu(@Request() r: any, @Param('mesa') mesa: string, @Query('c') codigo: string) {
    return this.qr.menu(r.mesaPublica.empresaId, r.mesaPublica.sucursalId, mesa, codigo);
  }

  @Post()
  @LimitePublico('mesa-qr-pedido', 8)
  pedir(@Request() r: any, @Param('mesa') mesa: string, @Body() b: any) {
    return this.qr.pedir(r.mesaPublica.empresaId, r.mesaPublica.sucursalId, mesa, b);
  }
}
