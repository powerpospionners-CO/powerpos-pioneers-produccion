import { Module } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { DuenoModule } from '../dueno/dueno.module';
import { ReportesModule } from '../reportes/reportes.module';
import { CostosModule } from '../costos/costos.module';
import { FinancieroModule } from '../financiero/financiero.module';
import { AsistenteController } from './asistente.controller';
import { AsistenteService } from './asistente.service';

@Module({
  imports: [DuenoModule, ReportesModule, CostosModule, FinancieroModule],
  controllers: [AsistenteController],
  providers: [AsistenteService, RolesGuard],
})
export class AsistenteModule {}
