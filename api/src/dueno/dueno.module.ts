import { Module } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { DuenoController } from './dueno.controller';
import { DuenoService } from './dueno.service';
import { ResumenDiarioService } from './resumen-diario.service';

@Module({ controllers: [DuenoController], providers: [DuenoService, ResumenDiarioService, RolesGuard], exports: [DuenoService] })
export class DuenoModule {}
