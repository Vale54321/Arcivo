import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtModuleOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { CryptoModule } from 'common/crypto/crypto.module';
import { DatabaseModule } from 'database/database.module';
import { LoggingModule } from 'logging/logging.module';
import { UserModule } from 'user/user.module';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { AuthCookiesService } from './auth-cookies.service';
import { AuthProviderController } from './auth-provider.controller';
import { IdentityRepository } from './identities/identity.repository';
import { IdentityService } from './identities/identity.service';
import type { AuthProvider } from './providers/auth-provider.interface';
import {
  AUTH_PROVIDER_CLASSES,
  AUTH_PROVIDERS,
  AuthProviderRegistry,
} from './providers/auth-provider.registry';
import { RedirectLoginService } from './redirect-login.service';
import { SessionModule } from './sessions/session.module';
import { LoginRateLimiterService } from './login-rate-limiter.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { AdminGuard } from './guards/admin.guard';
import { AdminOrSelfGuard } from './guards/admin-or-self.guard';
import { JwtStrategy } from './strategies/jwt.strategy';

@Module({
  imports: [
    CryptoModule,
    DatabaseModule,
    LoggingModule,
    SessionModule,
    UserModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (configService: ConfigService): JwtModuleOptions => ({
        secret: configService.getOrThrow<string>('ARCIVO_JWT_SECRET'),
        signOptions: { algorithm: 'HS256' },
      }),
    }),
  ],
  controllers: [AuthController, AuthProviderController],
  providers: [
    ...AUTH_PROVIDER_CLASSES,
    {
      provide: AUTH_PROVIDERS,
      inject: AUTH_PROVIDER_CLASSES,
      useFactory: (...providers: AuthProvider[]) => providers,
    },
    AuthProviderRegistry,
    AuthCookiesService,
    AuthService,
    IdentityRepository,
    IdentityService,
    RedirectLoginService,
    LoginRateLimiterService,
    JwtStrategy,
    JwtAuthGuard,
    AdminGuard,
    AdminOrSelfGuard,
  ],
  exports: [AuthService, JwtAuthGuard, AdminGuard, AdminOrSelfGuard],
})
export class AuthModule {}
