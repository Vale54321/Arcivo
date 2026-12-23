import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { SettingsService } from 'settings/settings.service';
import type {
  AuthProvider,
  CredentialsAuthProvider,
  RedirectAuthProvider,
} from './auth-provider.interface';
import { OidcAuthProvider } from './oidc/oidc.provider';
import { PasswordAuthProvider } from './password/password.provider';

/** All ways to log in. Credentials are checked in this order. */
export const AUTH_PROVIDER_CLASSES = [PasswordAuthProvider, OidcAuthProvider];

export const AUTH_PROVIDERS = Symbol('AUTH_PROVIDERS');

@Injectable()
export class AuthProviderRegistry {
  constructor(
    @Inject(AUTH_PROVIDERS) private readonly providers: readonly AuthProvider[],
    private readonly settings: SettingsService,
  ) {
    // Without a second way to log in, only administrators could still use Arcivo.
    settings.addRule((values) =>
      !values['auth.passwordLoginEnabled'] &&
      !providers.some((provider) => provider.kind === 'redirect' && provider.isEnabled(values))
        ? { 'auth.passwordLoginEnabled': 'required' }
        : {},
    );
  }

  get(id: string): AuthProvider | undefined {
    return this.providers.find((provider) => provider.id === id);
  }

  enabledCredentialsProviders(): CredentialsAuthProvider[] {
    return this.enabled().filter((provider) => provider.kind === 'credentials');
  }

  enabledRedirectProviders(): RedirectAuthProvider[] {
    return this.enabled().filter((provider) => provider.kind === 'redirect');
  }

  /** `enabledOnly: false` also finds a provider whose settings are being tested. */
  getRedirectProvider(id: string, { enabledOnly = true } = {}): RedirectAuthProvider {
    const provider = this.get(id);
    if (
      provider?.kind !== 'redirect' ||
      (enabledOnly && !provider.isEnabled(this.settings.all()))
    ) {
      throw new NotFoundException('This login provider is not available');
    }
    return provider;
  }

  private enabled(): AuthProvider[] {
    return this.providers.filter((provider) => provider.isEnabled(this.settings.all()));
  }
}
