import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserEntity } from 'database/database.types';
import { UserService } from 'user/user.service';
import { PasswordService } from 'user/password.service';
import type { AccessTokenResponse, LoginRequest } from '@arcivo/api-contracts';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { LoginRateLimiterService } from './login-rate-limiter.service';

const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=4,t=3$/nCF7yxUaMMlTjcEon0smA$wtS04jbhulPEGPH8uMeXSyA2mAdH9R6NC8mgoYfB/SM';
const DEFAULT_ADMIN_EMAIL = 'admin@example.com';

@Injectable()
export class AuthService {
  constructor(
    private readonly jwtService: JwtService,
    private readonly userService: UserService,
    private readonly passwordService: PasswordService,
    private readonly configService: ConfigService,
    private readonly loginRateLimiter: LoginRateLimiterService,
  ) {}

  async login(dto: LoginRequest, clientIp: string): Promise<AccessTokenResponse> {
    const attempt = await this.loginRateLimiter.reserve(dto.email, clientIp);
    try {
      const response = await this.verifyCredentials(dto);
      await this.loginRateLimiter.succeed(attempt);
      return response;
    } catch (error) {
      if (!(error instanceof UnauthorizedException)) await this.loginRateLimiter.cancel(attempt);
      throw error;
    }
  }

  private async verifyCredentials(dto: LoginRequest): Promise<AccessTokenResponse> {
    const user = await this.userService.findByEmailForAuthentication(dto.email);
    const isPasswordValid = await this.passwordService.verify(
      user?.passwordHash ?? DUMMY_PASSWORD_HASH,
      dto.password,
    );
    if (!user || !isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return await this.issueAccessToken(user);
  }

  async loginAsDefaultAdminForDevelopment(): Promise<AccessTokenResponse> {
    const enabled = this.configService.get<boolean>('DEV_AUTO_AUTH_DEFAULT_ADMIN');
    const isProduction = this.configService.get<string>('NODE_ENV') === 'production';
    if (!enabled || isProduction) throw new NotFoundException();

    const user = await this.userService.findByEmailForAuthentication(DEFAULT_ADMIN_EMAIL);
    if (!user?.isAdmin) throw new NotFoundException();

    return await this.issueAccessToken(user);
  }

  async issueAccessToken(
    user: Pick<UserEntity, 'id' | 'email' | 'isAdmin'>,
  ): Promise<AccessTokenResponse> {
    const payload: JwtPayload = {
      sub: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
    };

    return { accessToken: await this.jwtService.signAsync(payload) };
  }
}
