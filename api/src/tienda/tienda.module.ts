import { ProductosModule } from '../productos/productos.module';
import { Module } from '@nestjs/common';
import { PedidosModule } from '../pedidos/pedidos.module';
import { RolesGuard } from '../auth/roles.guard';
import { TiendaService } from './tienda.service';
import {
  TiendaAdminController,
  TiendaPublicaController,
} from './tienda.controller';
import { PedidosPublicosGuard } from './pedidos-publicos.guard';
import { BoldService } from './bold.service';
import { TiendaRegistros } from './tienda-registros';
import { AceptacionesTienda } from './aceptaciones';
import { TiendaExtrasService } from './tienda-extras.service';
import { TiendaExperienciaService } from './tienda-experiencia.service';
import { LimitePublicoGuard } from './limite-publico.guard';
import { CampanasService } from './campanas.service';
import { OpinionesService } from './opiniones';
@Module({
  imports: [PedidosModule, ProductosModule],
  providers: [TiendaService, BoldService, RolesGuard, PedidosPublicosGuard, TiendaRegistros, AceptacionesTienda, TiendaExtrasService, TiendaExperienciaService, LimitePublicoGuard, CampanasService, OpinionesService],
  controllers: [TiendaAdminController, TiendaPublicaController],
})
export class TiendaModule {}
