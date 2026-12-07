import { Module } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { AsistenciaController } from './asistencia.controller';
import { AsistenciaService } from './asistencia.service';

@Module({
  controllers: [AsistenciaController],
  providers: [AsistenciaService, RolesGuard],
})
export class AsistenciaModule {}
