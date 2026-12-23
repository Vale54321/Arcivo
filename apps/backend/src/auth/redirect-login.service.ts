import { Injectable } from '@nestjs/common';
import { SecretBoxService } from 'common/crypto/secret-box.service';
import { SettingsService } from 'settings/settings.service';
import { IdentityService } from './identities/identity.service';
import { ExternalLoginError } from './providers/auth-provider.interface';
import { AuthProviderRegistry } from './providers/auth-provider.registry';

export const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;
const COOKIE_PURPOSE = 'redirect-login';

interface PendingLogin {
  provider: string;
  state: Record<string, string>;
  expiresAt: number;
  /** Set if a logged-in user links an account instead of logging in. */
  linkUserId?: string;
}

/**
 * Logs in through the page of another provider. What has to be remembered until
 * the browser comes back is in an encrypted cookie. This also makes sure that
 * the same browser completes the login that started it.
 */
@Injectable()
export class RedirectLoginService {
  constructor(
    private readonly registry: AuthProviderRegistry,
    private readonly identityService: IdentityService,
    private readonly secretBox: SecretBoxService,
    private readonly settings: SettingsService,
  ) {}

  async begin(providerId: string, linkUserId?: string): Promise<{ url: string; cookie: string }> {
    const provider = this.registry.getRedirectProvider(providerId);
    const { url, state } = await provider.beginLogin(this.callbackUrl(providerId));
    const pending: PendingLogin = {
      provider: providerId,
      state,
      expiresAt: Date.now() + LOGIN_TIMEOUT_MS,
      linkUserId,
    };
    return { url, cookie: this.secretBox.seal(JSON.stringify(pending), COOKIE_PURPOSE) };
  }

  /** Whether the login in this cookie links an account to a logged-in user. */
  isLinking(cookie: string | undefined): boolean {
    return Boolean(this.open(cookie)?.linkUserId);
  }

  /** Returns the user to log in, or null if an account was linked. */
  async complete(
    providerId: string,
    query: string,
    cookie: string | undefined,
  ): Promise<{ userId: string } | null> {
    const provider = this.registry.getRedirectProvider(providerId);
    const pending = this.open(cookie);
    if (pending?.provider !== providerId || pending.expiresAt < Date.now()) {
      throw new ExternalLoginError('expired');
    }

    // From the settings and not from the request, whose host can be forged.
    const callbackUrl = new URL(this.callbackUrl(providerId));
    callbackUrl.search = query;
    const identity = await provider.completeLogin(callbackUrl, pending.state);

    if (pending.linkUserId) {
      await this.identityService.link(provider, identity, pending.linkUserId);
      return null;
    }
    const user = await this.identityService.logIn(provider, identity);
    return { userId: user.id };
  }

  private callbackUrl(providerId: string): string {
    const publicUrl = this.settings.get('general.publicUrl');
    return `${publicUrl}/api/v1/auth/providers/${providerId}/callback`;
  }

  private open(cookie: string | undefined): PendingLogin | null {
    const json = cookie && this.secretBox.open(cookie, COOKIE_PURPOSE);
    return json ? (JSON.parse(json) as PendingLogin) : null;
  }
}
