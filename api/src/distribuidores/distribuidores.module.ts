import { CreditoCorreoService } from './credito-correo.service';
import { Module } from '@nestjs/common';
import { MetasController, MetasService } from './metas.service';
import { DistribuidoresService } from './distribuidores.service';
import { DistribuidoresController } from './distribuidores.controller';
import { PedidosDistribuidorService } from './pedidos-distribuidor.service';
import { PedidosDistribuidorController } from './pedidos-distribuidor.controller';
import { PedidosModule } from '../pedidos/pedidos.module';

@Module({
  imports: [PedidosModule],
  controllers: [DistribuidoresController, PedidosDistribuidorController, MetasController],
  providers: [CreditoCorreoService, DistribuidoresService, PedidosDistribuidorService, MetasService],
})
export class DistribuidoresModule {}
