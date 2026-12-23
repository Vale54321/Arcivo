import { z } from 'zod';
import { isoDateTimeSchema, uuidSchema } from './common';
import { settingChangesSchema } from './settings';

export const loginRequestSchema = z
  .object({
    email: z.email().max(320),
    password: z.string().min(8).max(128),
  })
  .strict();
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const accessTokenResponseSchema = z.object({
  accessToken: z.string().min(1),
});
export type AccessTokenResponse = z.infer<typeof accessTokenResponseSchema>;

export const authProviderParamsSchema = z
  .object({ provider: z.string().regex(/^[a-z][a-z0-9-]{0,31}$/) })
  .strict();
export type AuthProviderParams = z.infer<typeof authProviderParamsSchema>;

/** A login that takes place on the page of an identity provider. */
export const redirectProviderSchema = z.object({ id: z.string(), name: z.string() });
export type RedirectProvider = z.infer<typeof redirectProviderSchema>;

export const loginOptionsResponseSchema = z.object({
  /**
   * If false, only administrators can still log in with a password. This is the
   * way back in when the identity provider is not available.
   */
  passwordLoginEnabled: z.boolean(),
  redirectProviders: z.array(redirectProviderSchema),
});
export type LoginOptionsResponse = z.infer<typeof loginOptionsResponseSchema>;

export const authorizationUrlResponseSchema = z.object({ url: z.url() });
export type AuthorizationUrlResponse = z.infer<typeof authorizationUrlResponseSchema>;

/**
 * Passed as `?error=` to the login or account page, because a failed redirect
 * login has no response body that the page could read.
 */
export const REDIRECT_LOGIN_ERRORS = [
  /** The user cancelled, or the identity provider refused the login. */
  'denied',
  /** Took too long, or was started in another browser or at another address. */
  'expired',
  /** The provider is not reachable, or its answer cannot be trusted. */
  'provider_failed',
  /** There is no linked account, and new accounts are not created. */
  'not_registered',
  /** Another account uses the email address. It has to be linked first. */
  'account_exists',
  /** The provider did not send an email address, so no account can be created. */
  'email_missing',
  /** The external account already belongs to another user. */
  'already_linked',
] as const;
export const redirectLoginErrorSchema = z.enum(REDIRECT_LOGIN_ERRORS);
export type RedirectLoginError = z.infer<typeof redirectLoginErrorSchema>;

export const identityResponseSchema = z.object({
  id: uuidSchema,
  provider: z.string(),
  /** The email address or name of the external account, to recognize it. */
  label: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  lastLoginAt: isoDateTimeSchema.nullable(),
});
export type IdentityResponse = z.infer<typeof identityResponseSchema>;
export const identitiesResponseSchema = z.array(identityResponseSchema);

/** Unsaved settings to try out. Missing ones are taken from the saved settings. */
export const testProviderRequestSchema = z.object({ changes: settingChangesSchema }).strict();
export type TestProviderRequest = z.infer<typeof testProviderRequestSchema>;

export const testProviderResponseSchema = z.object({
  ok: z.boolean(),
  message: z.string().nullable(),
});
export type TestProviderResponse = z.infer<typeof testProviderResponseSchema>;
