import { expect, test } from '@playwright/test';
import { ADMIN, logInAsNewUser, submitLogin } from './auth.js';
import { expectPageFitsScreen, openSidebarOnSmallScreen } from './layout.js';
import { allowAccess, createPocketIdUser, LOCALHOST_URL, logInToPocketId } from './pocket-id.js';
import { takeScreenshot } from './screenshot.js';

const LOGIN_BUTTON = { name: 'Mit Pocket ID anmelden' };

test.use({ baseURL: LOCALHOST_URL });

test('logs in with Pocket ID and keeps the session', async ({ page }) => {
  const user = await createPocketIdUser(page.request, 'Grace Hopper');
  await logInToPocketId(page, user);

  await page.goto('/login/');
  await expect(page.getByRole('button', LOGIN_BUTTON)).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'login-with-provider');
  await page.getByRole('button', LOGIN_BUTTON).click();
  await allowAccess(page);

  // Arcivo created an account with the name from Pocket ID.
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();
  await expect(page).toHaveURL('/');
  await openSidebarOnSmallScreen(page);
  await expect(page.getByRole('link', { name: user.displayName })).toBeInViewport();

  // Without a valid access token, the session cookie gets a new one.
  await page.evaluate(() => localStorage.setItem('arcivo:access-token', 'expired'));
  await page.reload();
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();

  await page.goto('/account/');
  await expect(page.getByText(`${user.email} · zuletzt am`)).toBeVisible();
  // It is the only way for this user to log in.
  await page.getByRole('button', { name: 'Verknüpfung mit Pocket ID entfernen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByRole('alert')).toContainText('einzige Möglichkeit');

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL('/login/');
  await page.goto('/');
  await expect(page).toHaveURL('/login/');
});

test('links an existing account before it can be used', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  const { email } = (await (await page.request.get('/api/v1/users/me', { headers })).json()) as {
    email: string;
  };
  await page.goto('/account/');
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL('/login/');

  // The same email address alone does not open the account.
  await logInToPocketId(page, await createPocketIdUser(page.request, 'Erika Mustermann', email));
  await page.goto('/login/');
  await page.getByRole('button', LOGIN_BUTTON).click();
  await allowAccess(page);
  await expect(page.getByRole('alert')).toContainText('gibt es schon ein Konto');
  await expect(page).toHaveURL('/login/');
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'login-account-exists');
});

test('links and unlinks Pocket ID on the account page', async ({ page }) => {
  await logInAsNewUser(page);
  await logInToPocketId(page, await createPocketIdUser(page.request, 'Erika Beispiel'));

  await page.goto('/account/');
  await page.getByRole('button', { name: 'Mit Pocket ID verknüpfen' }).click();
  await allowAccess(page);
  await expect(page.getByText('Die Anmeldung wurde verknüpft.')).toBeVisible();
  await expect(page).toHaveURL('/account/');
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'account-linked');

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL('/login/');
  await page.getByRole('button', LOGIN_BUTTON).click();
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();

  await page.goto('/account/');
  await page.getByRole('button', { name: 'Verknüpfung mit Pocket ID entfernen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByRole('button', { name: 'Mit Pocket ID verknüpfen' })).toBeVisible();
});

test('shows the server settings to administrators only', async ({ page }) => {
  await page.goto('/login/');
  await submitLogin(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL('/');
  await page.goto('/settings/server/');
  await expect(page.getByLabel('Öffentliche Adresse', { exact: true })).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'server-settings');

  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  const headers = await logInAsNewUser(page);
  await page.goto('/settings/');
  await expect(page.getByRole('link', { name: 'Server' })).toHaveCount(0);
  await page.goto('/settings/server/');
  await expect(page.getByRole('alert')).toContainText('Nur Administratoren');
  expect((await page.request.get('/api/v1/settings', { headers })).status()).toBe(403);
});
