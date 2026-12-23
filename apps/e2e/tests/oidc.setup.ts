import { expect, test as setup } from '@playwright/test';
import { ADMIN, submitLogin } from './auth.js';
import { createPocketIdClient, LOCALHOST_URL, POCKET_ID } from './pocket-id.js';
import { takeScreenshot } from './screenshot.js';

setup.use({ baseURL: LOCALHOST_URL });

/**
 * Connects Arcivo with Pocket ID like an administrator would: only with the
 * settings page. All browsers share the server, so this runs once before them.
 */
setup('sets up the login with Pocket ID on the settings page', async ({ page }) => {
  await page.goto('/login/');
  await expect(page.getByRole('button', { name: /^Mit .* anmelden$/ })).toHaveCount(0);
  await submitLogin(page, ADMIN.email, ADMIN.password);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await page.getByRole('link', { name: 'Server' }).click();

  const oidc = page.getByRole('form', { name: 'OpenID Connect' });
  await oidc.getByRole('switch', { name: 'OpenID Connect verwenden' }).click();
  await oidc.getByRole('button', { name: 'Speichern' }).click();
  // Nothing may be saved while something is missing, also in another section.
  await expect(oidc.getByRole('alert')).toContainText('„Öffentliche Adresse“');
  await expect(oidc.getByText('Wird benötigt, wenn OpenID Connect')).toHaveCount(2);
  await oidc.scrollIntoViewIfNeeded();
  await takeScreenshot(page, 'server-settings-problems');

  const general = page.getByRole('form', { name: 'Allgemein' });
  await general.getByRole('button', { name: 'Aktuelle Adresse übernehmen' }).click();
  await expect(general.getByLabel('Öffentliche Adresse', { exact: true })).toHaveValue(
    LOCALHOST_URL,
  );
  await general.getByRole('button', { name: 'Speichern' }).click();
  await expect(general.getByRole('status')).toContainText('Gespeichert');

  const callbackUrl = await oidc.locator('code', { hasText: '/callback' }).innerText();
  const client = await createPocketIdClient(page.request, callbackUrl);
  await oidc.getByLabel('Name des Anbieters', { exact: true }).fill('Pocket ID');
  await oidc.getByLabel('Client-ID', { exact: true }).fill(client.id);
  await oidc.getByLabel('Client-Secret', { exact: true }).fill(client.secret);
  await oidc.getByRole('switch', { name: 'Neue Konten automatisch anlegen' }).click();

  await oidc.getByLabel('Issuer-URL', { exact: true }).fill(`${POCKET_ID.url}/wrong`);
  await oidc.getByRole('button', { name: 'Verbindung testen' }).click();
  await expect(oidc.getByRole('alert')).toContainText('konnte nicht erreicht werden');
  await oidc.getByLabel('Issuer-URL', { exact: true }).fill(POCKET_ID.url);
  await oidc.getByRole('button', { name: 'Verbindung testen' }).click();
  await expect(oidc.getByRole('status')).toContainText('Der Anbieter ist erreichbar');
  await oidc.scrollIntoViewIfNeeded();
  await takeScreenshot(page, 'server-settings-oidc');

  await oidc.getByRole('button', { name: 'Speichern' }).click();
  await expect(oidc.getByRole('status')).toContainText('Gespeichert');

  await page.reload();
  await expect(oidc.getByLabel('Client-ID', { exact: true })).toHaveValue(client.id);
  // The secret never comes back from the server.
  await expect(oidc.getByLabel('Client-Secret', { exact: true })).toHaveValue('');
  await expect(oidc.getByLabel('Client-Secret', { exact: true })).toHaveAttribute(
    'placeholder',
    /gesetzt/,
  );
  expect(await page.content()).not.toContain(client.secret);
});
