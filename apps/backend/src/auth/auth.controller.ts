import { Body, Controller, HttpCode, Ip, Post, Res } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { AuthService } from './auth.service';
import { TooManyLoginAttemptsException } from './login-rate-limiter.service';
import {
  accessTokenResponseSchema,
  loginRequestSchema,
  type AccessTokenResponse,
  type LoginRequest,
} from '@arcivo/api-contracts';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';

@Controller('auth')
@ApiTags('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticate with an email address and password' })
  @ApiOkResponse({ description: 'Signed JWT access token' })
  @ApiBadRequestResponse({ description: 'Invalid login request' })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  @ApiTooManyRequestsResponse({
    description: 'Too many failed login attempts. The Retry-After header contains the wait time.',
  })
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) dto: LoginRequest,
    @Ip() clientIp: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse> {
    try {
      return accessTokenResponseSchema.parse(await this.authService.login(dto, clientIp));
    } catch (error) {
      if (error instanceof TooManyLoginAttemptsException) {
        response.setHeader('Retry-After', error.retryAfterSeconds);
      }
      throw error;
    }
  }

  @Post('development-login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in as the default administrator during local development' })
  @ApiOkResponse({ description: 'Signed JWT access token' })
  async developmentLogin(): Promise<AccessTokenResponse> {
    return accessTokenResponseSchema.parse(
      await this.authService.loginAsDefaultAdminForDevelopment(),
    );
  }
}
