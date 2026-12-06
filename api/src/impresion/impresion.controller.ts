import { Body, Controller, Get, Patch, Post, Request, Sse, UseGuards, Header } from '@nestjs/common';
import { validarTicket } from './ticket-config';
import { Observable, interval, map, merge } from 'rxjs';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ImpresionService } from './impresion.service';
import { ImpresionEventosService } from './impresion-eventos.service';
import { AgenteImpresionGuard } from './agente-impresion.guard';
import { ejecutarImpresionEscritorio } from './transporte-escritorio';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
@Controller('impresion')
export class ImpresionController {
  constructor(
    private readonly impresionService: ImpresionService,
    private readonly eventos: ImpresionEventosService,
  ) {}

  @Get('capacidades')
  capacidades() { return { escritorio: true, protocolo: 1, transporte: 'ESC_POS_LOCAL' }; }

  @Get('estado')
  @Header('Cache-Control', 'no-store, private')
  estado(@Request() req: any) { return this.eventos.estado(req.user.empresaId); }

  @Get('ticket/configuracion')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  configuracionTicket(@Request() req: any) { return this.impresionService.configuracionTicket(req.user.empresaId); }

  @Patch('ticket/configuracion')
  @Roles('ADMIN_EMPRESA')
  guardarTicket(@Request() req: any, @Body() body: any) { return this.impresionService.guardarTicket(req.user.empresaId, validarTicket(body)); }

  @Post('ticket/vista-previa')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  vistaPrevia(@Request() req: any, @Body() body: any) { return this.impresionService.vistaPreviaRecibo(req.user.empresaId, validarTicket(body)); }

  @Post('comanda')
  imprimirComanda(@Body() pedido: any, @Request() req: any) {
    return ejecutarImpresionEscritorio(req.headers['x-powerpos-desktop'] === '1', () => this.impresionService.imprimirComanda(pedido, req.user.empresaId));
  }

  @Post('ticket')
  imprimirTicket(@Body() pedido: any, @Request() req: any) {
    return ejecutarImpresionEscritorio(req.headers['x-powerpos-desktop'] === '1', () => this.impresionService.imprimirRecibo(pedido, req.user.empresaId));
  }

  @Post('comandas')
  imprimirComandas(@Body() datos: { comandas: any[]; abrirCajon?: boolean }, @Request() req: any) {
    return ejecutarImpresionEscritorio(req.headers['x-powerpos-desktop'] === '1', () => this.impresionService.imprimirComandas(datos?.comandas, req.user.empresaId, datos?.abrirCajon === true));
  }

  @Post('abrir-cajon')
  abrirCajon(@Request() req: any) {
    return ejecutarImpresionEscritorio(req.headers['x-powerpos-desktop'] === '1', () => this.impresionService.abrirCajon(req.user.empresaId));
  }
}

// Canal aparte para el agente de impresión: no usa sesión de usuario (JWT de
// 8h), sino un token propio por empresa que no expira (ver AgenteImpresionGuard).
@Controller('impresion')
export class ImpresionAgenteController {
  constructor(private readonly eventos: ImpresionEventosService) {}

  @Sse('stream')
  @UseGuards(AgenteImpresionGuard)
  stream(@Request() req: any): Observable<MessageEvent> {
    const trabajos$ = this.eventos.paraEmpresa(req.empresaId).pipe(map((trabajo) => ({ data: trabajo }) as MessageEvent));
    // Sin esto, Railway (u otro proxy intermedio) corta la conexión SSE por
    // inactividad cuando pasa un rato sin ventas; el agente se reconecta
    // solo, pero cualquier trabajo que llegue justo en ese hueco se pierde
    // (no hay cómo reintentarlo). Un latido cada 20s mantiene la conexión
    // viva; el agente lo identifica por tipo 'PING' y lo ignora.
    const latido$ = interval(20000).pipe(map(() => ({ data: { tipo: 'PING' } }) as MessageEvent));
    return merge(trabajos$, latido$);
  }

  @Post('confirmar')
  @UseGuards(AgenteImpresionGuard)
  async confirmar(@Body() body: { id: string; ok: boolean; motivo?: string }, @Request() req: any) {
    await this.eventos.confirmar(body.id, body.ok, body.motivo, req.empresaId);
    return { recibido: true };
  }
}
