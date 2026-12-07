import { Controller, Get, Post, Put, Body, Param, Patch, UseGuards, Request, Query, Sse } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { PedidosService } from './pedidos.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { Roles } from '../auth/roles.decorator';
import { RolesGuard } from '../auth/roles.guard';
import { PedidosEventosService } from './pedidos-eventos.service';
import { OperacionesVentaService, CobroCredito, DevolucionVenta } from './operaciones-venta.service';
import { ParseIntPipe } from '@nestjs/common';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('pedidos')
export class PedidosController {
  constructor(private readonly pedidosService: PedidosService, private readonly eventos: PedidosEventosService, private readonly operaciones: OperacionesVentaService) {}

  @Get('inventario-pendiente')
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  inventarioPendiente(@Request() req: any) { return this.pedidosService.inventarioPendiente(req.user.empresaId, req.user.sucursalId); }

  @Patch('inventario-pendiente')
  @Roles('ADMIN_EMPRESA')
  configurarInventarioPendiente(@Request() req: any, @Body() body: { activo: boolean }) {
    return this.pedidosService.configurarInventarioPendiente(req.user.empresaId, req.user.sucursalId, body.activo, req.user.id);
  }

  @Get('hora-feliz')
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  horaFeliz(@Request() req: any) { return this.pedidosService.horaFeliz(req.user.empresaId, req.user.sucursalId); }

  @Put('hora-feliz')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  configurarHoraFeliz(@Request() req: any, @Body() body: unknown) {
    return this.pedidosService.configurarHoraFeliz(req.user.empresaId, req.user.sucursalId, body, req.user.id);
  }

  @Get('creditos')
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  creditos(@Request() req: any) { return this.operaciones.creditos(req.user); }

  @Get('consulta')
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  async consultarVenta(@Query('numero') numero: string, @Request() req: any) {
    const pedido = await this.operaciones.buscar(numero, req.user);
    return this.pedidosService.obtenerPedido(pedido.id, req.user.empresaId);
  }

  @Post(':id/cobros-credito')
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  cobrarCredito(@Param('id', ParseIntPipe) id: number, @Body() datos: CobroCredito, @Request() req: any) { return this.operaciones.cobrar(id, datos, req.user); }

  @Post(':id/devoluciones')
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  devolver(@Param('id', ParseIntPipe) id: number, @Body() datos: DevolucionVenta, @Request() req: any) { return this.operaciones.devolver(id, datos, req.user); }

  @Sse('stream')
  stream(@Request() req: any): Observable<MessageEvent> {
    return this.eventos.paraEmpresa(req.user.empresaId).pipe(map((data) => ({ data }) as MessageEvent));
  }

  @Post()
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  crear(@Body() body: any, @Request() req: any) {
    return this.pedidosService.crearPedido(
      body,
      req.user.id,
      req.user.empresaId,
    );
  }

  @Get()
  @Roles('CAJERO', 'COCINERO', 'ADMIN_EMPRESA', 'GERENTE', 'DOMICILIARIO')
  listar(@Request() req: any, @Query('sucursalId') sucursalId?: string, @Query('cajaId') cajaId?: string, @Query('fecha') fecha?: string) {
    return this.pedidosService.listarPedidos(
      req.user.empresaId,
      sucursalId ? +sucursalId : undefined,
      cajaId ? +cajaId : undefined,
      fecha,
    );
  }

  @Get('estadisticas')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  estadisticas(@Request() req: any) {
    return this.pedidosService.obtenerEstadisticas(req.user.empresaId);
  }

  @Get(':id')
  @Roles('CAJERO', 'COCINERO', 'ADMIN_EMPRESA', 'GERENTE', 'DOMICILIARIO')
  obtener(@Param('id') id: string, @Request() req: any) {
    return this.pedidosService.obtenerPedido(+id, req.user.empresaId);
  }

  @Patch(':id/estado')
  @Roles('COCINERO', 'CAJERO', 'ADMIN_EMPRESA', 'GERENTE', 'DOMICILIARIO')
  actualizarEstado(@Param('id') id: string, @Body() body: { estado: string }, @Request() req: any) {
    return this.pedidosService.actualizarEstado(+id, body.estado, req.user.empresaId, req.user.id);
  }

  @Patch(':id/pago')
  @Roles('CAJERO', 'ADMIN_EMPRESA', 'GERENTE')
  actualizarPago(@Param('id') id: string, @Body() body: any, @Request() req: any) {
    return this.pedidosService.actualizarPago(+id, body, req.user.id, req.user.empresaId, req.user.rol);
  }
}
