import { Module } from '@nestjs/common';
import { FotoPerfilController, FotoPerfilService } from './foto-perfil';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController, SeguridadCuentaController, SoporteController } from './auth.controller';
import { JwtStrategy } from './jwt.strategy';
import { jwtSecret } from './jwt-secret';
import { AuthRateGuard } from './auth-rate.guard';
import { SeguridadCuentaService } from './seguridad-cuenta.service';
import { SoporteService } from './soporte.service';
import { BloqueoCuentaService } from './bloqueo-cuenta.service';

@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: jwtSecret(),
        signOptions: { expiresIn: '8h' },
      }),
    }),
  ],
  providers: [AuthService, JwtStrategy, AuthRateGuard, SeguridadCuentaService, SoporteService, BloqueoCuentaService, FotoPerfilService],
  controllers: [AuthController, SeguridadCuentaController, SoporteController, FotoPerfilController],
  exports: [AuthService, SeguridadCuentaService, SoporteService],
})
export class AuthModule {}
