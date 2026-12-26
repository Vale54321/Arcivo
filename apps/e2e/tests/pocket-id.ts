import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

/**
 * The real Pocket ID from `compose.test.yml`, as an example for a provider with
 * OpenID Connect.
 */
export const POCKET_ID = {
  url: process.env.POCKET_ID_URL ?? 'https://id.arcivo.test:1411',
  apiKey: process.env.POCKET_ID_API_KEY ?? 'e2e-only-api-key-0123456789',
};

/** Pocket ID only sends people back to addresses with https or localhost. */
export const LOCALHOST_URL = process.env.LOCALHOST_URL ?? 'http://localhost:3000';

export interface PocketIdUser {
  id: string;
  email: string;
  displayName: string;
}

async function post(
  request: APIRequestContext,
  path: string,
  data: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const response = await request.post(`${POCKET_ID.url}/api/admin/${path}`, {
    headers: { 'X-API-KEY': POCKET_ID.apiKey },
    data,
  });
  await expect(response).toBeOK();
  return (await response.json()) as Record<string, unknown>;
}

export async function createPocketIdClient(
  request: APIRequestContext,
  callbackUrl: string,
): Promise<{ id: string; secret: string }> {
  const client = await post(request, 'clients', {
    name: 'Arcivo',
    callbackURLs: [callbackUrl],
    pkceEnabled: true,
  });
  const { secret } = client.createdSecret as { secret: string };
  return { id: client.id as string, secret };
}

export async function createPocketIdUser(
  request: APIRequestContext,
  displayName: string,
  email = `e2e-${randomUUID()}@example.com`,
): Promise<PocketIdUser> {
  const [firstName, lastName] = displayName.split(' ');
  const { id } = await post(request, 'users', {
    username: `e2e-${randomUUID()}`,
    email,
    firstName,
    lastName,
    displayName,
  });
  return { id: id as string, email, displayName };
}

/** Uploads a drawn portrait, because the default picture only shows the initials. */
export async function uploadPocketIdPicture(page: Page, user: PocketIdUser): Promise<void> {
  await page.setContent(`
    <svg width="256" height="256" viewBox="0 0 64 64" style="display: block">
      <rect width="64" height="64" fill="#7dd3fc" />
      <circle cx="32" cy="64" r="22" fill="#1d4ed8" />
      <circle cx="32" cy="27" r="13" fill="#fcd9b6" />
      <path d="M18 27a14 14 0 0 1 28 0q-14-8-28 0" fill="#78350f" />
    </svg>`);
  const response = await page.request.put(
    `${POCKET_ID.url}/api/admin/users/${user.id}/profile-picture`,
    {
      headers: { 'X-API-KEY': POCKET_ID.apiKey },
      multipart: {
        file: {
          name: 'portrait.png',
          mimeType: 'image/png',
          buffer: await page.locator('svg').screenshot(),
        },
      },
    },
  );
  await expect(response).toBeOK();
}

/**
 * Logs the browser in at Pocket ID with a one-time code. People use a passkey
 * instead, which not every browser can simulate.
 */
export async function logInToPocketId(page: Page, user: PocketIdUser): Promise<void> {
  const { token } = await post(page.request, `users/${user.id}/one-time-access-token`, {});
  const response = await page.request.post(`${POCKET_ID.url}/api/one-time-access-token`, {
    data: { token },
  });
  await expect(response).toBeOK();
}

/** Confirms on the page of Pocket ID that Arcivo may read the profile. */
export async function allowAccess(page: Page): Promise<void> {
  await expect(page).toHaveURL((url) => url.origin === POCKET_ID.url);
  await page.getByRole('button', { name: /^(Continue to|Weiter zu) Arcivo$/ }).click();
}
