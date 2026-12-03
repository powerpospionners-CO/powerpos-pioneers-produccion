import { ReferenciasService } from './referencias.service';
import { Module } from '@nestjs/common';
import { ProductosService } from './productos.service';
import { ProductosController } from './productos.controller';
import { NotificacionesModule } from '../notificaciones/notificaciones.module';
import { OrigenesService } from './origenes.service';

@Module({
  imports: [NotificacionesModule],
  controllers: [ProductosController],
  providers: [ProductosService, OrigenesService, ReferenciasService],
  exports: [ProductosService, ReferenciasService],
})
export class ProductosModule {}
