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
  // The access token stays valid. The session cookie has to go, because it would
  // log in the browser that belongs to `request`.
  await expect(await request.post('/api/v1/auth/logout')).toBeOK();
  return { Authorization: `Bearer ${accessToken}` };
}

export interface TestUser {
  email: string;
  password: string;
  displayName: string;
}

/** Creates a user with an empty library through the API. */
export async function createUser(
  request: APIRequestContext,
  displayName = 'Erika Mustermann',
): Promise<TestUser> {
  const user = { email: `e2e-${randomUUID()}@example.com`, password: randomUUID(), displayName };
  const admin = await authorize(request, ADMIN.email, ADMIN.password);
  const created = await request.post('/api/v1/users', { headers: admin, data: user });
  await expect(created).toBeOK();
  return user;
}

/** Logs in through the login page and opens the empty list of documents. */
export async function logIn(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login/');
  await submitLogin(page, email, password);
  await expect(page.getByRole('heading', { name: 'Ordner', level: 1 })).toBeVisible();
  await page.goto('/documents/');
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();
}

/**
 * Creates a user with an empty library and logs in through the login page. Every
 * test gets its own user, so tests can run at the same time. Returns the header
 * for API requests of this user.
 */
export async function logInAsNewUser(page: Page): Promise<{ Authorization: string }> {
  const { email, password } = await createUser(page.request);
  const headers = await authorize(page.request, email, password);
  await logIn(page, email, password);
  return headers;
}
