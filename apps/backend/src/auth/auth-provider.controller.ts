import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiFoundResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  authProviderParamsSchema,
  idParamsSchema,
  testProviderRequestSchema,
  type AuthProviderParams,
  type AuthorizationUrlResponse,
  type IdentityResponse,
  type IdParams,
  type LoginOptionsResponse,
  type TestProviderRequest,
  type TestProviderResponse,
} from '@arcivo/api-contracts';
import type { Request, Response } from 'express';
import { ZodValidationPipe } from 'common/pipes/zod-validation.pipe';
import { BaseService } from 'logging/base.service';
import { LoggingService } from 'logging/logging.service';
import { SettingsService } from 'settings/settings.service';
import { AuthCookiesService } from './auth-cookies.service';
import { ApiAdminOnly } from './decorators/api-access.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { IdentityService } from './identities/identity.service';
import type { AuthenticatedUser } from './interfaces/authenticated-user.interface';
import { ExternalLoginError } from './providers/auth-provider.interface';
import { AuthProviderRegistry } from './providers/auth-provider.registry';
import { LOGIN_TIMEOUT_MS, RedirectLoginService } from './redirect-login.service';
import { SessionService } from './sessions/session.service';

/** Works with every provider. Nothing in here is specific to OpenID Connect. */
@Controller('auth')
@ApiTags('auth')
export class AuthProviderController extends BaseService {
  constructor(
    private readonly registry: AuthProviderRegistry,
    private readonly redirectLogin: RedirectLoginService,
    private readonly identityService: IdentityService,
    private readonly sessionService: SessionService,
    private readonly cookies: AuthCookiesService,
    private readonly settings: SettingsService,
    loggingService: LoggingService,
  ) {
    super(loggingService);
  }

  @Get('providers')
  @ApiOperation({ summary: 'List the ways to log in' })
  @ApiOkResponse({ description: 'Login options returned' })
  getLoginOptions(): LoginOptionsResponse {
    return {
      passwordLoginEnabled: this.settings.get('auth.passwordLoginEnabled'),
      redirectProviders: this.registry.enabledRedirectProviders().map((provider) => ({
        id: provider.id,
        name: provider.displayName(this.settings.all()),
      })),
    };
  }

  @Get('providers/:provider/login')
  @ApiOperation({ summary: 'Open the login page of a provider in the browser' })
  @ApiParam({ name: 'provider' })
  @ApiQuery({ name: 'redirected', required: false })
  @ApiFoundResponse({ description: 'Redirect to the provider, or to the login page on failure' })
  async login(
    @Param(new ZodValidationPipe(authProviderParamsSchema)) { provider }: AuthProviderParams,
    @Query('redirected') redirected: string | undefined,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    // The provider sends the browser back to the public URL. The cookie has to
    // be set there, even if Arcivo was opened at another address. Only tried
    // once, because a proxy may change the host name that arrives here.
    const publicUrl = this.settings.get('general.publicUrl');
    if (publicUrl && new URL(publicUrl).host !== request.headers.host && !redirected) {
      const path = `/api/v1/auth/providers/${provider}/login?redirected=1`;
      response.redirect(`${publicUrl}${path}`);
      return;
    }

    try {
      const { url, cookie } = await this.redirectLogin.begin(provider);
      this.cookies.setLogin(request, response, cookie, LOGIN_TIMEOUT_MS);
      response.redirect(url);
    } catch (error) {
      response.redirect(`/login/?error=${this.toErrorCode(error)}`);
    }
  }

  @Get('providers/:provider/callback')
  @ApiOperation({ summary: 'Complete a login after the provider sent the browser back' })
  @ApiParam({ name: 'provider' })
  @ApiFoundResponse({ description: 'Redirect to Arcivo' })
  async callback(
    @Param(new ZodValidationPipe(authProviderParamsSchema)) { provider }: AuthProviderParams,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const cookie = this.cookies.readLogin(request);
    this.cookies.clearLogin(request, response);
    const query = request.originalUrl.split('?')[1] ?? '';

    try {
      const login = await this.redirectLogin.complete(provider, query, cookie);
      if (!login) {
        response.redirect(`/account/?linked=${provider}`);
        return;
      }
      const session = await this.sessionService.start(login.userId);
      this.cookies.setSession(request, response, session);
      // The page gets its access token with the session cookie, so no token
      // appears in an address or the browser history.
      response.redirect('/');
    } catch (error) {
      const page = this.redirectLogin.isLinking(cookie) ? 'account' : 'login';
      response.redirect(`/${page}/?error=${this.toErrorCode(error)}`);
    }
  }

  @Post('providers/:provider/link')
  @HttpCode(200)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Link an account of a provider to the current user',
    description: 'Returns the address to open in the browser.',
  })
  @ApiParam({ name: 'provider' })
  @ApiOkResponse({ description: 'Address returned' })
  @ApiNotFoundResponse({ description: 'The provider is not available' })
  @ApiServiceUnavailableResponse({ description: 'The provider is not reachable' })
  async link(
    @Param(new ZodValidationPipe(authProviderParamsSchema)) { provider }: AuthProviderParams,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<AuthorizationUrlResponse> {
    try {
      const { url, cookie } = await this.redirectLogin.begin(provider, user.id);
      this.cookies.setLogin(request, response, cookie, LOGIN_TIMEOUT_MS);
      return { url };
    } catch (error) {
      if (!(error instanceof ExternalLoginError)) throw error;
      this.toErrorCode(error);
      throw new ServiceUnavailableException('The login provider is not reachable');
    }
  }

  @Post('providers/:provider/test')
  @HttpCode(200)
  @ApiBearerAuth()
  // The lowest guard runs first. The role is only known after the token was checked.
  @ApiAdminOnly()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({
    summary: 'Check the connection to a provider',
    description: 'Settings in the body are tried out without saving them.',
  })
  @ApiParam({ name: 'provider' })
  @ApiOkResponse({ description: 'Result returned' })
  @ApiNotFoundResponse({ description: 'The provider does not exist' })
  async test(
    @Param(new ZodValidationPipe(authProviderParamsSchema)) params: AuthProviderParams,
    @Body(new ZodValidationPipe(testProviderRequestSchema)) dto: TestProviderRequest,
  ): Promise<TestProviderResponse> {
    const provider = this.registry.getRedirectProvider(params.provider, { enabledOnly: false });
    const settings = this.settings.preview(dto.changes);
    try {
      await provider.testSettings(settings);
      return { ok: true, message: null };
    } catch (error) {
      return { ok: false, message: (error as Error).message };
    }
  }

  @Get('identities')
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'List the linked accounts of the current user' })
  @ApiOkResponse({ description: 'Linked accounts returned' })
  async getIdentities(@CurrentUser() user: AuthenticatedUser): Promise<IdentityResponse[]> {
    return await this.identityService.list(user.id);
  }

  @Delete('identities/:id')
  @HttpCode(204)
  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Unlink an account from the current user' })
  @ApiParam({ name: 'id', description: 'UUID of the linked account' })
  @ApiNoContentResponse({ description: 'Account unlinked' })
  @ApiNotFoundResponse({ description: 'Linked account not found' })
  @ApiConflictResponse({ description: 'It is the only way to log in' })
  async deleteIdentity(
    @Param(new ZodValidationPipe(idParamsSchema)) { id }: IdParams,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    await this.identityService.unlink(user.id, id);
  }

  /** The browser only gets a code. Details are for the administrator. */
  private toErrorCode(error: unknown): string {
    if (error instanceof ExternalLoginError) {
      this.logger.warn(`External login failed (${error.code}): ${error.message}`);
      return error.code;
    }
    this.logger.error(error as Error, (error as Error).stack);
    return 'provider_failed';
  }
}
