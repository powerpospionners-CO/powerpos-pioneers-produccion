import { Module } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { AsistenciaController, MarcacionPublicaController, MarcacionPublicaGuard } from './asistencia.controller';
import { LimitePublicoGuard } from '../tienda/limite-publico.guard';
import { AsistenciaService } from './asistencia.service';

@Module({
  controllers: [AsistenciaController, MarcacionPublicaController],
  providers: [AsistenciaService, RolesGuard, MarcacionPublicaGuard, LimitePublicoGuard],
})
export class AsistenciaModule {}
