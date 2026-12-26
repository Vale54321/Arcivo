import { z } from 'zod';
import type { ExternalIdentity } from '../auth-provider.interface';

const emailSchema = z.email().max(320);
const MAX_NAME_LENGTH = 100;
const MAX_URL_LENGTH = 2048;

export type OidcClaims = { iss: string; sub: string } & Record<string, unknown>;

/**
 * The email address is only used to fill in a new account, never to find an
 * existing one. That would let anybody take over an account at a provider where
 * people can enter any address.
 */
export function toExternalIdentity(
  claims: OidcClaims,
  adminGroup: string | null,
): ExternalIdentity {
  const email = emailSchema.safeParse(claims.email);
  return {
    issuer: claims.iss,
    subject: claims.sub,
    email: email.success ? email.data : null,
    displayName: firstText(claims.name, claims.preferred_username, claims.nickname),
    pictureUrl: toWebAddress(claims.picture),
    // Without the claim, the groups are unknown. Nobody should lose the role then.
    ...(adminGroup &&
      hasGroups(claims) && { isAdmin: toGroups(claims.groups).includes(adminGroup) }),
  };
}

export function hasGroups({ groups }: OidcClaims): boolean {
  return groups !== undefined && groups !== null;
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    const text = typeof value === 'string' ? value.trim().slice(0, MAX_NAME_LENGTH) : '';
    if (text) return text;
  }
  return null;
}

function toWebAddress(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH) return null;
  const url = URL.parse(value);
  return url && ['https:', 'http:'].includes(url.protocol) ? url.href : null;
}

function toGroups(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}
