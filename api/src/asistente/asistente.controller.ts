import { Body, Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../auth/roles.guard';
import { Roles } from '../auth/roles.decorator';
import { AsistenteService } from './asistente.service';

// Solo el dueño y el gerente: el asistente lee ventas, finanzas y control del personal.
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('ADMIN_EMPRESA', 'GERENTE')
@Controller('asistente')
export class AsistenteController {
  constructor(private readonly asistente: AsistenteService) {}

  @Get('estado')
  estado() {
    return { disponible: this.asistente.disponible() };
  }

  @Post('preguntar')
  preguntar(@Request() req: any, @Body() body: any) {
    return this.asistente.preguntar(req.user, body?.pregunta, body?.historial);
  }

  @Post('descripcion-producto')
  describir(@Request() req: any, @Body() body: any) {
    return this.asistente.describirProducto(req.user, { productoId: body?.productoId, nombre: body?.nombre, categoriaId: body?.categoriaId });
  }
}
