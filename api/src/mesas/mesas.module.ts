import { Module } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { PedidosModule } from '../pedidos/pedidos.module';
import { MesasController } from './mesas.controller';
import { MesasService } from './mesas.service';
import { MesaQrService } from './mesa-qr.service';
import { MesaPublicaGuard, MesaQrPublicaController } from './mesa-qr.controller';
import { LimitePublicoGuard } from '../tienda/limite-publico.guard';

@Module({
  imports: [PedidosModule],
  controllers: [MesasController, MesaQrPublicaController],
  providers: [MesasService, MesaQrService, RolesGuard, MesaPublicaGuard, LimitePublicoGuard],
})
export class MesasModule {}
