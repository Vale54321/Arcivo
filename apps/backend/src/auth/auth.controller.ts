import {
  Body,
  Controller,
  HttpCode,
  Ip,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { UserService } from 'user/user.service';
import { AuthCookiesService } from './auth-cookies.service';
import { AuthService } from './auth.service';
import { SessionService } from './sessions/session.service';
import { TooManyLoginAttemptsException } from './login-rate-limiter.service';
import {
  loginRequestSchema,
  type AccessTokenResponse,
  type LoginRequest,
} from '@arcivo/api-contracts';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';

@Controller('auth')
@ApiTags('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly userService: UserService,
    private readonly sessionService: SessionService,
    private readonly cookies: AuthCookiesService,
  ) {}

  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Authenticate with an email address and password' })
  @ApiOkResponse({ description: 'Signed JWT access token' })
  @ApiBadRequestResponse({ description: 'Invalid login request' })
  @ApiUnauthorizedResponse({ description: 'Invalid email or password' })
  @ApiForbiddenResponse({
    description: 'Password login is turned off for users who are not administrators',
  })
  @ApiTooManyRequestsResponse({
    description: 'Too many failed login attempts. The Retry-After header contains the wait time.',
  })
  async login(
    @Body(new ZodValidationPipe(loginRequestSchema)) dto: LoginRequest,
    @Ip() clientIp: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse> {
    try {
      const user = await this.authService.login(dto, clientIp);
      this.cookies.setSession(request, response, await this.sessionService.start(user.id));
      return await this.authService.issueAccessToken(user);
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
    return await this.authService.issueAccessToken(
      await this.authService.findDefaultAdminForDevelopment(),
    );
  }

  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Get a new access token with the session cookie' })
  @ApiOkResponse({ description: 'Signed JWT access token' })
  @ApiUnauthorizedResponse({ description: 'There is no session or it has ended' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AccessTokenResponse> {
    const token = this.cookies.readSession(request);
    const resumed = token ? await this.sessionService.resume(token) : null;
    if (!resumed) throw new UnauthorizedException('The session has ended');

    this.cookies.setSession(request, response, resumed.session);
    return await this.authService.issueAccessToken(await this.userService.findById(resumed.userId));
  }

  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'End the session of this browser' })
  @ApiNoContentResponse({ description: 'Logged out' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = this.cookies.readSession(request);
    if (token) await this.sessionService.end(token);
    this.cookies.clearSession(request, response);
  }
}
