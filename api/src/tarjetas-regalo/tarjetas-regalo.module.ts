import { Global, Module } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { TarjetasRegaloController } from './tarjetas-regalo.controller';
import { TarjetasRegaloService } from './tarjetas-regalo.service';

@Global()
@Module({
  controllers: [TarjetasRegaloController],
  providers: [TarjetasRegaloService, RolesGuard],
  exports: [TarjetasRegaloService],
})
export class TarjetasRegaloModule {}
