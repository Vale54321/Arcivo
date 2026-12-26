import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { ADMIN, authorize, createUser, logIn, submitLogin } from './auth.js';
import {
  closeSidebarOnSmallScreen,
  expectPageFitsScreen,
  openSidebarOnSmallScreen,
} from './layout.js';
import { takeScreenshot } from './screenshot.js';

test('changes the own name and email address', async ({ page }) => {
  const user = await createUser(page.request);
  await logIn(page, user.email, user.password);
  await page.goto('/account/');

  const name = page.getByLabel('Anzeigename');
  const email = page.getByLabel('E-Mail-Adresse');
  await expect(name).toHaveValue(user.displayName);
  await expect(email).toHaveValue(user.email);

  const newEmail = `e2e-${randomUUID()}@example.com`;
  await name.fill('Erika Beispiel');
  await email.fill(newEmail);
  await page.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(page.getByRole('status')).toHaveText('Deine Kontodaten wurden gespeichert.');
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'account-saved');

  // The sidebar shows the new name right away.
  await openSidebarOnSmallScreen(page);
  await expect(page.getByRole('link', { name: 'Erika Beispiel', exact: true })).toBeInViewport();
  await closeSidebarOnSmallScreen(page);

  await page.reload();
  await expect(name).toHaveValue('Erika Beispiel');
  await expect(email).toHaveValue(newEmail);

  await page.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page).toHaveURL('/login/');
  await logIn(page, newEmail, user.password);
});

test('does not accept the email address of another user', async ({ page }) => {
  const other = await createUser(page.request);
  const user = await createUser(page.request);
  await logIn(page, user.email, user.password);
  await page.goto('/account/');

  const email = page.getByLabel('E-Mail-Adresse');
  await expect(email).toHaveValue(user.email);
  await email.fill(other.email);
  await page.getByRole('button', { name: 'Änderungen speichern' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);

  await page.reload();
  await expect(email).toHaveValue(user.email);
});

test('administrators create users', async ({ page, browser }) => {
  await openUserManagement(page);
  const user = {
    displayName: 'Max Neumann',
    email: `e2e-${randomUUID()}@example.com`,
    password: randomUUID(),
  };

  await page.getByRole('button', { name: 'Benutzer hinzufügen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Benutzer erstellen' });
  const submit = dialog.getByRole('button', { name: 'Benutzer erstellen' });
  await dialog.getByLabel('Anzeigename').fill(user.displayName);
  await dialog.getByLabel('Initiales Passwort').fill(user.password);

  // An address that is taken keeps the dialog open.
  await dialog.getByLabel('E-Mail-Adresse').fill(ADMIN.email);
  await submit.click();
  await expect(dialog.getByRole('alert')).toBeVisible();

  await dialog.getByLabel('E-Mail-Adresse').fill(user.email);
  await takeScreenshot(page, 'user-create');
  await submit.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('Max Neumann wurde erstellt.');
  await expect(page.getByText(user.email)).toBeVisible();
  await expectPageFitsScreen(page);

  // The new user can log in with the initial password.
  const context = await browser.newContext();
  await logIn(await context.newPage(), user.email, user.password);
  await context.close();
});

test('administrators edit users', async ({ page }) => {
  const user = await createUser(page.request, 'Vorher Name');
  await openUserManagement(page);
  const dialog = await editUser(page, user.email);
  await expect(dialog.getByLabel('Anzeigename')).toHaveValue('Vorher Name');
  await expect(dialog.getByLabel('E-Mail-Adresse')).toHaveValue(user.email);

  // Nothing changes when the dialog is cancelled.
  await dialog.getByLabel('Anzeigename').fill('Verworfen');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(dialog).toBeHidden();
  await editUser(page, user.email);
  await expect(dialog.getByLabel('Anzeigename')).toHaveValue('Vorher Name');

  const newEmail = `e2e-${randomUUID()}@example.com`;
  await dialog.getByLabel('Anzeigename').fill('Nachher Name');
  await dialog.getByLabel('E-Mail-Adresse').fill(newEmail);
  await takeScreenshot(page, 'user-edit');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('status')).toHaveText('Nachher Name wurde gespeichert.');

  await page.reload();
  await expect(page.getByText(newEmail)).toBeVisible();
  await expect(page.getByText(user.email)).toHaveCount(0);
  await editUser(page, newEmail);
  await expect(dialog.getByLabel('Anzeigename')).toHaveValue('Nachher Name');
});

test('administrators reset passwords', async ({ page, browser }) => {
  const user = await createUser(page.request);
  await openUserManagement(page);
  const dialog = await editUser(page, user.email);
  const newPassword = randomUUID();
  await dialog.getByLabel('Neues Passwort').fill(newPassword);
  await dialog.getByRole('button', { name: 'Passwort zurücksetzen' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Passwort wurde zurückgesetzt.');
  await takeScreenshot(page, 'user-password-reset');

  const context = await browser.newContext();
  const userPage = await context.newPage();
  await userPage.goto('/login/');
  await submitLogin(userPage, user.email, user.password);
  await expect(userPage.getByRole('alert')).toHaveText('E-Mail-Adresse oder Passwort ist falsch.');
  await logIn(userPage, user.email, newPassword);
  await context.close();
  await authorize(page.request, user.email, newPassword);
});

test('administrators make other users administrators', async ({ page, browser }) => {
  const user = await createUser(page.request);
  const context = await browser.newContext();
  const userPage = await context.newPage();
  await logIn(userPage, user.email, user.password);
  await userPage.goto('/settings/users/');
  await expect(userPage.getByRole('alert')).toContainText('Nur Administratoren');

  await openUserManagement(page);
  const dialog = await editUser(page, user.email);
  const checkbox = dialog.getByRole('checkbox', { name: 'Administrator' });
  await expect(checkbox).not.toBeChecked();
  await checkbox.check();
  await takeScreenshot(page, 'user-admin');
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'settings-users');

  await userPage.reload();
  await expect(userPage.getByRole('link', { name: 'Benutzer', exact: true })).toBeVisible();
  await expect(userPage.getByText(user.email)).toBeVisible();
  await context.close();

  // Other tests expect only one administrator.
  await editUser(page, user.email);
  await checkbox.uncheck();
  await dialog.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(dialog).toBeHidden();
});

async function openUserManagement(page: Page): Promise<void> {
  await page.goto('/login/');
  await submitLogin(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL('/');
  await page.goto('/settings/users/');
  await expect(page.getByRole('heading', { name: 'Benutzerverwaltung' })).toBeVisible();
}

/** Opens the edit dialog. The list also holds the users of other tests. */
async function editUser(page: Page, email: string) {
  await page
    .locator('section div')
    .filter({ hasText: email })
    .filter({ has: page.getByRole('button', { name: 'Bearbeiten' }) })
    .last()
    .getByRole('button', { name: 'Bearbeiten' })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Benutzer bearbeiten' });
  await expect(dialog).toBeVisible();
  return dialog;
}
