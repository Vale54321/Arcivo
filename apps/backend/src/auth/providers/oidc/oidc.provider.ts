import { Injectable, Logger } from '@nestjs/common';
import type { SettingKey, SettingValues } from '@arcivo/api-contracts';
import * as client from 'openid-client';
import { SettingsService } from 'settings/settings.service';
import {
  ExternalLoginError,
  type ExternalIdentity,
  type RedirectAuthProvider,
  type RedirectLogin,
} from '../auth-provider.interface';
import { syncedAdminGroup } from './oidc-admins';
import { hasGroups, toExternalIdentity } from './oidc-claims';

const REQUIRED_SETTINGS = [
  'general.publicUrl',
  'auth.oidc.issuerUrl',
  'auth.oidc.clientId',
] as const satisfies readonly SettingKey[];
const REQUEST_TIMEOUT_SECONDS = 10;
const DISCOVERY_MAX_AGE_MS = 60 * 60 * 1000;

/**
 * Login with any OpenID Connect provider, such as Pocket ID, Authentik or
 * Keycloak. Uses the authorization code flow with PKCE, state and nonce.
 */
@Injectable()
export class OidcAuthProvider implements RedirectAuthProvider {
  readonly id = 'oidc';
  readonly kind = 'redirect';

  private readonly logger = new Logger(OidcAuthProvider.name);
  private discovered: { configuration: Promise<client.Configuration>; expiresAt: number } | null =
    null;

  constructor(private readonly settings: SettingsService) {
    settings.addRule((values) =>
      values['auth.oidc.enabled']
        ? Object.fromEntries(
            REQUIRED_SETTINGS.filter((key) => !values[key]).map((key) => [key, 'required']),
          )
        : {},
    );
    settings.addRule((values) =>
      values['auth.oidc.enabled'] &&
      values['auth.oidc.syncAdmins'] &&
      !values['auth.oidc.adminGroup']
        ? { 'auth.oidc.adminGroup': 'required' }
        : {},
    );
    settings.watch(
      ['auth.oidc.issuerUrl', 'auth.oidc.clientId', 'auth.oidc.clientSecret'],
      () => (this.discovered = null),
    );
  }

  isEnabled(settings: Readonly<SettingValues>): boolean {
    return settings['auth.oidc.enabled'] && REQUIRED_SETTINGS.every((key) => settings[key]);
  }

  allowsRegistration(settings: Readonly<SettingValues>): boolean {
    return settings['auth.oidc.autoRegister'];
  }

  displayName(settings: Readonly<SettingValues>): string {
    return settings['auth.oidc.name'];
  }

  async beginLogin(callbackUrl: string): Promise<RedirectLogin> {
    const configuration = await this.getConfiguration();
    const codeVerifier = client.randomPKCECodeVerifier();
    const state = client.randomState();
    const nonce = client.randomNonce();

    const url = client.buildAuthorizationUrl(configuration, {
      redirect_uri: callbackUrl,
      scope: this.settings.get('auth.oidc.scopes'),
      code_challenge: await client.calculatePKCECodeChallenge(codeVerifier),
      code_challenge_method: 'S256',
      state,
      nonce,
    });
    return { url: url.href, state: { codeVerifier, state, nonce } };
  }

  async completeLogin(callbackUrl: URL, login: Record<string, string>): Promise<ExternalIdentity> {
    const configuration = await this.getConfiguration();
    try {
      const tokens = await client.authorizationCodeGrant(configuration, callbackUrl, {
        pkceCodeVerifier: login.codeVerifier,
        expectedState: login.state,
        expectedNonce: login.nonce,
        idTokenExpected: true,
      });
      const idToken = tokens.claims()!;

      // Many providers only put the email address and groups in here. The
      // library checks that the answer is about the same person.
      const userInfo = configuration.serverMetadata().userinfo_endpoint
        ? await client.fetchUserInfo(configuration, tokens.access_token, idToken.sub)
        : {};
      const claims = { ...idToken, ...userInfo, iss: idToken.iss, sub: idToken.sub };
      const adminGroup = syncedAdminGroup(this.settings.all());
      if (adminGroup && !hasGroups(claims)) {
        this.logger.warn(
          'The provider sent no "groups" claim, so the administrator group has no effect. ' +
            'It may need the additional scope "groups".',
        );
      }
      return toExternalIdentity(claims, adminGroup);
    } catch (error) {
      if (error instanceof client.AuthorizationResponseError) {
        throw new ExternalLoginError(
          error.error === 'access_denied' ? 'denied' : 'provider_failed',
          describeError(error),
          { cause: error },
        );
      }
      throw providerFailed(error);
    }
  }

  async testSettings(settings: Readonly<SettingValues>): Promise<void> {
    if (!settings['auth.oidc.issuerUrl']) throw new Error('The issuer URL is missing');
    try {
      await discover(settings);
    } catch (error) {
      throw new Error(describeError(error), { cause: error });
    }
  }

  private async getConfiguration(): Promise<client.Configuration> {
    if (!this.discovered || this.discovered.expiresAt < Date.now()) {
      this.discovered = {
        configuration: discover(this.settings.all()),
        expiresAt: Date.now() + DISCOVERY_MAX_AGE_MS,
      };
    }
    const current = this.discovered;
    try {
      return await current.configuration;
    } catch (error) {
      // Try again with the next login instead of keeping the failure.
      if (this.discovered === current) this.discovered = null;
      throw providerFailed(error);
    }
  }
}

async function discover(settings: Readonly<SettingValues>): Promise<client.Configuration> {
  const issuer = new URL(settings['auth.oidc.issuerUrl']);
  return await client.discovery(
    issuer,
    settings['auth.oidc.clientId'],
    undefined,
    clientAuthentication(settings['auth.oidc.clientSecret']),
    {
      timeout: REQUEST_TIMEOUT_SECONDS,
      execute: [
        client.enableNonRepudiationChecks,
        // Only if the administrator entered an http address on purpose.
        ...(issuer.protocol === 'http:' ? [client.allowInsecureRequests] : []),
      ],
    },
  );
}

/** Sends the secret the way the provider supports. Without one, PKCE protects the login. */
function clientAuthentication(secret: string): client.ClientAuth {
  if (!secret) return client.None();
  const post = client.ClientSecretPost(secret);
  const basic = client.ClientSecretBasic(secret);
  return (server, ...rest) => {
    // The standard says that a provider without this list supports "basic".
    const methods = server.token_endpoint_auth_methods_supported ?? ['client_secret_basic'];
    const authenticate = methods.includes('client_secret_post') ? post : basic;
    authenticate(server, ...rest);
  };
}

function providerFailed(error: unknown): ExternalLoginError {
  return new ExternalLoginError('provider_failed', describeError(error), { cause: error });
}

/** The reason is often only in the cause, such as "connect ECONNREFUSED". */
function describeError(error: unknown): string {
  const messages: string[] = [];
  for (let current = error; current instanceof Error; current = current.cause) {
    if (current.message && !messages.includes(current.message)) messages.push(current.message);
    if (
      current instanceof client.AuthorizationResponseError ||
      current instanceof client.ResponseBodyError
    ) {
      messages.push([current.error, current.error_description].filter(Boolean).join(', '));
    }
  }
  // The provider wrote parts of it, so it must not be able to add lines to the log.
  return messages.join(': ').replace(/\s+/g, ' ') || String(error);
}
