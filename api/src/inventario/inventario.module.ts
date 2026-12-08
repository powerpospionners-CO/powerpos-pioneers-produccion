import { Module } from '@nestjs/common';
import { InventarioService } from './inventario.service';
import { InventarioController } from './inventario.controller';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { EmpaquesService } from './empaques.service';
import { EmpaquesController } from './empaques.controller';
import { ConteoFisicoController } from './conteo-fisico.controller';
import { ConteoFisicoService } from './conteo-fisico.service';

@Module({
  imports: [NotificacionesModule],
  controllers: [EmpaquesController, ConteoFisicoController, InventarioController],
  providers: [InventarioService, EmpaquesService, ConteoFisicoService],
  exports: [InventarioService],
})
export class InventarioModule {}
