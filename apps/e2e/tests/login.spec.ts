import { expect, test } from '@playwright/test';
import { ADMIN, submitLogin } from './auth.js';
import {
  closeSidebarOnSmallScreen,
  expectPageFitsScreen,
  openSidebarOnSmallScreen,
} from './layout.js';
import { takeScreenshot } from './screenshot.js';

test('logs in, stays logged in after a reload and logs out', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/login/');
  await expect(page.getByRole('heading', { name: 'Willkommen zurück' })).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'login');

  await submitLogin(page, ADMIN.email, ADMIN.password);

  const documentsHeading = page.getByRole('heading', { name: 'Dokumente', level: 1 });
  // The name comes from the API, so it proves that the token is accepted.
  const accountLink = page.getByRole('link', { name: ADMIN.displayName, exact: true });
  await expect(page).toHaveURL('/');
  await expect(documentsHeading).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'documents');
  if (await openSidebarOnSmallScreen(page)) await takeScreenshot(page, 'sidebar');
  await expect(accountLink).toBeInViewport({ ratio: 1 });

  await page.reload();
  await expect(documentsHeading).toBeVisible();
  await openSidebarOnSmallScreen(page);
  await expect(accountLink).toBeInViewport({ ratio: 1 });

  await accountLink.click();
  await expect(page.getByLabel('E-Mail-Adresse').first()).toHaveValue(ADMIN.email);
  await closeSidebarOnSmallScreen(page);
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'account');

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL('/login/');
  await page.goto('/');
  await expect(page).toHaveURL('/login/');
});

test('rejects a wrong password, then accepts the right one', async ({ page }) => {
  await page.goto('/login/');
  await submitLogin(page, ADMIN.email, 'wrong-password');

  await expect(page.getByRole('alert')).toHaveText('E-Mail-Adresse oder Passwort ist falsch.');
  await expect(page).toHaveURL('/login/');
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'login-wrong-password');

  // Also keeps failed logins from adding up across the browsers, which share
  // one account.
  await submitLogin(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL('/');
});
