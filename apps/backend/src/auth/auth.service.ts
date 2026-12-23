import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, type JwtSignOptions } from '@nestjs/jwt';
import type { AccessTokenResponse, LoginRequest, UserResponse } from '@arcivo/api-contracts';
import { SettingsService } from 'settings/settings.service';
import { UserService } from 'user/user.service';
import { IdentityService } from './identities/identity.service';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { LoginRateLimiterService } from './login-rate-limiter.service';
import { AuthProviderRegistry } from './providers/auth-provider.registry';

const DEFAULT_ADMIN_EMAIL = 'admin@example.com';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly userService: UserService,
    private readonly providers: AuthProviderRegistry,
    private readonly identityService: IdentityService,
    private readonly configService: ConfigService,
    private readonly settings: SettingsService,
    private readonly loginRateLimiter: LoginRateLimiterService,
  ) {}

  /** Checks the credentials with all providers that accept a password. */
  async login(credentials: LoginRequest, clientIp: string): Promise<UserResponse> {
    const attempt = await this.loginRateLimiter.reserve(credentials.email, clientIp);
    try {
      const user = await this.verifyCredentials(credentials);
      await this.loginRateLimiter.succeed(attempt);
      return user;
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) await this.loginRateLimiter.cancel(attempt);
      throw error;
    }
  }

  private async verifyCredentials(credentials: LoginRequest): Promise<UserResponse> {
    for (const provider of this.providers.enabledCredentialsProviders()) {
      const result = await provider.authenticate(credentials);
      if (!result) continue;
      return result.kind === 'user'
        ? await this.userService.findById(result.userId)
        : await this.identityService.logIn(provider, result.identity);
    }
    throw new UnauthorizedException('Invalid email or password');
  }

  async findDefaultAdminForDevelopment(): Promise<UserResponse> {
    const enabled = this.configService.get<boolean>('ARCIVO_DEV_AUTO_AUTH_DEFAULT_ADMIN');
    const isProduction = this.configService.get<string>('NODE_ENV') === 'production';
    if (!enabled || isProduction) throw new NotFoundException();

    const user = await this.userService.findByEmailForAuthentication(DEFAULT_ADMIN_EMAIL);
    if (!user?.isAdmin) throw new NotFoundException();

    return await this.userService.findById(user.id);
  }

  async issueAccessToken(
    user: Pick<UserResponse, 'id' | 'email' | 'isAdmin'>,
  ): Promise<AccessTokenResponse> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
    };
    const expiresIn = this.settings.get('auth.accessTokenTtl') as JwtSignOptions['expiresIn'];

    return { accessToken: await this.jwtService.signAsync(payload, { expiresIn }) };
  }
}
