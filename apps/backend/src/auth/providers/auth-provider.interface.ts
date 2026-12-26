import type { RedirectLoginError, SettingValues } from '@arcivo/api-contracts';

/**
 * A way to log in. To add one, for example LDAP:
 *
 * 1. Add its settings to the catalog in `libs/api-contracts/src/settings.ts`.
 * 2. Implement CredentialsAuthProvider (Arcivo asks for the password) or
 *    RedirectAuthProvider (another page asks for it).
 * 3. Add the class to `AUTH_PROVIDER_CLASSES` in `auth-provider.registry.ts`.
 *
 * A provider only finds out who somebody is. Accounts, roles, sessions, the
 * login rate limit and the settings page are the same for all of them.
 */
export type AuthProvider = CredentialsAuthProvider | RedirectAuthProvider;

interface BaseAuthProvider {
  /** Used in URLs and stored with linked accounts, so it must never change. */
  readonly id: string;
  isEnabled(settings: Readonly<SettingValues>): boolean;
  /** Whether unknown people get a new account. */
  allowsRegistration(settings: Readonly<SettingValues>): boolean;
}

export interface CredentialsAuthProvider extends BaseAuthProvider {
  readonly kind: 'credentials';
  /** Returns null if the credentials are wrong or the user is unknown. */
  authenticate(credentials: Credentials): Promise<AuthenticationResult | null>;
}

export interface RedirectAuthProvider extends BaseAuthProvider {
  readonly kind: 'redirect';
  /** Name on the login button. */
  displayName(settings: Readonly<SettingValues>): string;
  /** Creates the address of the external login page. */
  beginLogin(callbackUrl: string): Promise<RedirectLogin>;
  /**
   * Checks the answer. `callbackUrl` includes the query of the request, and
   * `state` is what `beginLogin` returned in the same browser.
   */
  completeLogin(callbackUrl: URL, state: Record<string, string>): Promise<ExternalIdentity>;
  /** Checks unsaved settings. Throws an error that explains what is wrong. */
  testSettings(settings: Readonly<SettingValues>): Promise<void>;
}

export interface Credentials {
  email: string;
  password: string;
}

export interface RedirectLogin {
  url: string;
  /** Kept encrypted in the browser until the login is completed. */
  state: Record<string, string>;
}

export type AuthenticationResult =
  | { kind: 'user'; userId: string }
  | { kind: 'external'; identity: ExternalIdentity };

/** A person as the provider knows them. */
export interface ExternalIdentity {
  /** Together with `subject` a permanent, unique identifier. */
  issuer: string;
  subject: string;
  email: string | null;
  displayName: string | null;
  /** An http(s) address that browsers can load. */
  pictureUrl: string | null;
  /** Undefined if the provider does not decide who is an administrator. */
  isAdmin?: boolean;
}

/** A login that failed for a reason the user should see. */
export class ExternalLoginError extends Error {
  constructor(
    readonly code: RedirectLoginError,
    message: string = code,
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}
