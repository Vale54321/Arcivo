import { expect, test } from '@playwright/test';
import { ADMIN, createUser, logIn, logInAsNewUser, submitLogin } from './auth.js';
import { expectPageFitsScreen, openSidebarOnSmallScreen } from './layout.js';
import {
  allowAccess,
  createPocketIdUser,
  LOCALHOST_URL,
  logInToPocketId,
  POCKET_ID,
  uploadPocketIdPicture,
} from './pocket-id.js';
import { takeScreenshot } from './screenshot.js';

const LOGIN_BUTTON = { name: 'Mit Pocket ID anmelden' };

test.use({ baseURL: LOCALHOST_URL });

test('logs in with Pocket ID and keeps the session', async ({ page }) => {
  const user = await createPocketIdUser(page.request, 'Grace Hopper');
  await uploadPocketIdPicture(page, user);
  await logInToPocketId(page, user);

  await page.goto('/login/');
  await expect(page.getByRole('button', LOGIN_BUTTON)).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'login-with-provider');
  await page.getByRole('button', LOGIN_BUTTON).click();
  await allowAccess(page);

  // Arcivo created an account with the name from Pocket ID.
  await expect(page.getByRole('heading', { name: 'Ordner', level: 1 })).toBeVisible();
  await expect(page).toHaveURL('/');
  await openSidebarOnSmallScreen(page);
  const account = page.getByRole('link', { name: user.displayName });
  await expect(account).toBeInViewport();
  // The picture comes from Pocket ID and is really loaded, not replaced by the initials.
  const picture = account.locator('img');
  await expect(picture).toHaveAttribute('src', new RegExp(`^${POCKET_ID.url}/.*${user.id}`));
  await expect
    .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBeGreaterThan(0);

  // Without a valid access token, the session cookie gets a new one.
  await page.evaluate(() => localStorage.setItem('arcivo:access-token', 'expired'));
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Ordner', level: 1 })).toBeVisible();

  await page.goto('/account/');
  await expect(page.getByText(`${user.email} · zuletzt am`)).toBeVisible();
  await expect(page.getByText('Dein Profilbild kommt von')).toBeVisible();
  await takeScreenshot(page, 'account-provider-picture');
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
  await expect(page.getByRole('heading', { name: 'Ordner', level: 1 })).toBeVisible();

  await page.goto('/account/');
  await page.getByRole('button', { name: 'Verknüpfung mit Pocket ID entfernen' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Entfernen' }).click();
  await expect(page.getByRole('button', { name: 'Mit Pocket ID verknüpfen' })).toBeVisible();
});

test('administrators see how each user logs in', async ({ page, browser }) => {
  const pocketIdUser = await createPocketIdUser(page.request, 'Nur Pocket-ID');
  await uploadPocketIdPicture(page, pocketIdUser);
  await logInToPocketId(page, pocketIdUser);
  await page.goto('/login/');
  await page.getByRole('button', LOGIN_BUTTON).click();
  await allowAccess(page);
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();

  const linkedContext = await browser.newContext({ baseURL: LOCALHOST_URL });
  const linkedPage = await linkedContext.newPage();
  const linkedUser = await createUser(page.request, 'Beides Verknüpft');
  await logIn(linkedPage, linkedUser.email, linkedUser.password);
  await logInToPocketId(
    linkedPage,
    await createPocketIdUser(linkedPage.request, 'Beides Verknüpft'),
  );
  await linkedPage.goto('/account/');
  await linkedPage.getByRole('button', { name: 'Mit Pocket ID verknüpfen' }).click();
  await allowAccess(linkedPage);
  await expect(linkedPage.getByText('Die Anmeldung wurde verknüpft.')).toBeVisible();
  await linkedContext.close();

  const localUser = await createUser(page.request, 'Nur Lokal');
  await page.goto('/account/');
  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL('/login/');
  await submitLogin(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL('/');
  await page.goto('/settings/users/');

  for (const [email, tags] of [
    [pocketIdUser.email, ['Pocket ID']],
    [linkedUser.email, ['Lokal', 'Pocket ID']],
    [localUser.email, ['Lokal']],
  ] as const) {
    const details = page.getByText(email, { exact: true }).locator('..');
    await expect(details.getByRole('listitem')).toHaveText([...tags]);
  }
  await page.getByText(linkedUser.email, { exact: true }).scrollIntoViewIfNeeded();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'user-login-tags');
});

test('the provider can decide who is an administrator', async ({ page }) => {
  await page.goto('/login/');
  await submitLogin(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL('/');
  await page.goto('/settings/server/');
  const oidc = page.getByRole('form', { name: 'OpenID Connect' });
  const sync = oidc.getByRole('switch', { name: 'Administratoren vom Anbieter übernehmen' });
  const group = oidc.getByLabel('Administrator-Gruppe', { exact: true });
  await expect(sync).not.toBeChecked();
  await expect(group).toHaveCount(0);

  // Not saved, because all browsers share the server.
  await sync.click();
  await expect(group).toBeVisible();
  await oidc.getByRole('button', { name: 'Speichern' }).click();
  await expect(oidc.getByText('Wird benötigt, um Administratoren')).toBeVisible();
  await group.fill('arcivo-admins');
  await sync.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'server-settings-admins');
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
