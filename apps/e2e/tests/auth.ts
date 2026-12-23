import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

// The administrator that the database migrations create.
export const ADMIN = { email: 'admin@example.com', password: 'changeme', displayName: 'Admin' };

export async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('E-Mail-Adresse').fill(email);
  await page.getByLabel('Passwort').fill(password);
  await page.getByRole('button', { name: 'Anmelden', exact: true }).click();
}

/** Logs in through the API and returns the header for further requests. */
export async function authorize(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<{ Authorization: string }> {
  const response = await request.post('/api/v1/auth/login', { data: { email, password } });
  await expect(response).toBeOK();
  const { accessToken } = (await response.json()) as { accessToken: string };
  return { Authorization: `Bearer ${accessToken}` };
}

/**
 * Creates a user with an empty library and logs in through the login page. Every
 * test gets its own user, so tests can run at the same time. Returns the header
 * for API requests of this user.
 */
export async function logInAsNewUser(page: Page): Promise<{ Authorization: string }> {
  const email = `e2e-${randomUUID()}@example.com`;
  const password = randomUUID();
  const admin = await authorize(page.request, ADMIN.email, ADMIN.password);
  const created = await page.request.post('/api/v1/users', {
    headers: admin,
    data: { email, password, displayName: 'Erika Mustermann' },
  });
  await expect(created).toBeOK();

  await page.goto('/login/');
  await submitLogin(page, email, password);
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();
  return authorize(page.request, email, password);
}
