import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { MesasService } from './mesas.service';
import { MesaQrService } from './mesa-qr.service';

@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('mesas')
export class MesasController {
  constructor(private readonly mesas: MesasService, private readonly qr: MesaQrService) {}

  @Get('qr')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  verQr(@Request() req: any) { return this.qr.verConfig(req.user); }

  @Put('qr')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  configurarQr(@Request() req: any, @Body() body: any) { return this.qr.configurar(req.user, body); }

  @Get('qr/solicitudes')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  solicitudes(@Request() req: any) { return this.qr.solicitudes(req.user); }

  @Post('qr/solicitudes/:id/aceptar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  aceptar(@Request() req: any, @Param('id') id: string) { return this.qr.aceptar(req.user, id); }

  @Post('qr/solicitudes/:id/rechazar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  rechazar(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.qr.rechazar(req.user, id, body?.motivo); }

  @Get()
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  estado(@Request() req: any) { return this.mesas.estado(req.user); }

  @Put('plano')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  plano(@Request() req: any, @Body() body: any) { return this.mesas.guardarPlano(req.user, body); }

  @Get('espera')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  espera(@Request() req: any) { return this.mesas.espera(req.user); }

  @Post('espera')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  anotarEspera(@Request() req: any, @Body() body: any) { return this.mesas.anotarEspera(req.user, body); }

  @Post('espera/:id/sentar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  sentarEspera(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.mesas.sentarEspera(req.user, id, body?.mesa); }

  @Post('espera/:id/retirar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  retirarEspera(@Request() req: any, @Param('id') id: string) { return this.mesas.retirarEspera(req.user, id); }

  @Get('cocina')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO', 'COCINERO')
  cocina(@Request() req: any) { return this.mesas.cocina(req.user); }

  @Post(':numero/abrir')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  abrir(@Request() req: any, @Param('numero') numero: string, @Body() body: any) { return this.mesas.abrir(req.user, numero, body?.personas); }

  @Get('cuentas/:id')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  ver(@Request() req: any, @Param('id') id: string) { return this.mesas.ver(req.user, id); }

  @Post('cuentas/:id/items')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  agregar(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.mesas.agregar(req.user, id, body?.items); }

  @Delete('cuentas/:id/items/:linea')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  quitar(@Request() req: any, @Param('id') id: string, @Param('linea') linea: string, @Body() body: any) { return this.mesas.quitar(req.user, id, linea, body?.motivo); }

  @Post('cuentas/:id/enviar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  enviar(@Request() req: any, @Param('id') id: string) { return this.mesas.enviar(req.user, id); }

  @Patch('cuentas/:id/rondas/:n')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO', 'COCINERO')
  ronda(@Request() req: any, @Param('id') id: string, @Param('n') n: string, @Body() body: any) { return this.mesas.estadoRonda(req.user, id, n, body?.estado); }

  @Post('cuentas/:id/trasladar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  trasladar(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.mesas.trasladar(req.user, id, body?.mesa); }

  @Post('cuentas/:id/mover')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  mover(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.mesas.moverLineas(req.user, id, body?.lineas, body?.mesa); }

  @Post('cuentas/:id/asignar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  asignar(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.mesas.asignar(req.user, id, body?.asignaciones); }

  @Post('cuentas/:id/items/:linea/separar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  separar(@Request() req: any, @Param('id') id: string, @Param('linea') linea: string) { return this.mesas.separar(req.user, id, linea); }

  @Post('cuentas/:id/anular')
  @Roles('ADMIN_EMPRESA', 'GERENTE')
  anular(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.mesas.anular(req.user, id, body?.motivo); }

  @Post('cuentas/:id/cobrar')
  @Roles('ADMIN_EMPRESA', 'GERENTE', 'CAJERO')
  cobrar(@Request() req: any, @Param('id') id: string, @Body() body: any) { return this.mesas.cobrar(req.user, id, body); }
}
