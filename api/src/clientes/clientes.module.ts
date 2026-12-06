import { Module } from '@nestjs/common';
import { ClientesService } from './clientes.service';
import { ClientesController } from './clientes.controller';
import { ClientesPublicoController } from './clientes-publico.controller';
import { TiendaRegistros } from '../tienda/tienda-registros';
import { AceptacionesTienda } from '../tienda/aceptaciones';

@Module({
  controllers: [ClientesController, ClientesPublicoController],
  providers: [ClientesService, TiendaRegistros, AceptacionesTienda],
  exports: [ClientesService],
})
export class ClientesModule {}