import { expect, test } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import {
  closeSidebarOnSmallScreen,
  expectPageFitsScreen,
  openSidebarOnSmallScreen,
} from './layout.js';
import {
  closeUploadMessages,
  documentCard,
  expectThumbnail,
  openDocument,
  upload,
  type UploadFile,
} from './library.js';
import { takeScreenshot } from './screenshot.js';

// Documents go through the real conversion, which takes a few seconds each.
test.setTimeout(120_000);

const invoice: UploadFile = {
  name: 'scan_0001.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('Stadtwerke Musterstadt\nRechnung vom 14. März 2026\nStrom: 109,20 Euro\n'),
};

test('describes a document next to the PDF and finds it again', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  const tag = await page.request.post('/api/v1/tags', {
    headers,
    data: { name: 'Rechnung', color: 'amber' },
  });
  await expect(tag).toBeOK();
  await upload(page, invoice);
  await expectThumbnail(page, invoice.name);
  await closeUploadMessages(page);
  // The app does not report when the text of a document is ready.
  const [{ id }] = (await (await page.request.get('/api/v1/document', { headers })).json()) as [
    { id: string },
  ];
  await expect
    .poll(async () => (await page.request.get(`/api/v1/document/${id}`, { headers })).text(), {
      timeout: 30_000,
    })
    .toContain('Stadtwerke');

  const viewer = await openDocument(page, invoice.name);
  await viewer.getByRole('button', { name: 'Details', exact: true }).click();
  const details = page.getByRole('complementary', { name: 'Dokumentdetails' });

  // The date and the tag are suggested, because they are in the text.
  await details.getByRole('button', { name: '14.3.2026 als Dokumentdatum übernehmen' }).click();
  await expect(details.getByLabel('Dokumentdatum', { exact: true })).toHaveValue('2026-03-14');
  await details.getByRole('button', { name: 'Tag „Rechnung“ hinzufügen' }).click();
  // A new tag is created right here.
  const tags = details.getByRole('combobox', { name: 'Tags' });
  await tags.fill('Wohnung');
  await details.getByRole('option', { name: '„Wohnung“ erstellen' }).click();
  await expect(details.getByRole('button', { name: 'Tag „Wohnung“ entfernen' })).toBeVisible();
  await tags.press('Escape');
  await expect(details.getByRole('listbox')).toHaveCount(0);

  await details.getByLabel('Notizen').fill('Per Lastschrift bezahlt');
  await details.getByRole('button', { name: 'Feld hinzufügen' }).click();
  await details.getByLabel('Name des Feldes').fill('Rechnungsnummer');
  await details.getByLabel('Wert von Rechnungsnummer').fill('RE-4711');
  await details.getByLabel('Titel').fill('Stromrechnung März');
  await expect(details.getByText('Gespeichert', { exact: true })).toBeVisible();
  const renamed = page.getByRole('dialog', { name: 'Dokument Stromrechnung März' });
  await expect(renamed.getByRole('heading', { level: 2 })).toHaveText('Stromrechnung März');
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'document-details');

  // The last change is saved even if the document is closed right away.
  await details.getByLabel('Notizen').fill('Per Lastschrift bezahlt, Ablage erledigt');
  await page.getByRole('button', { name: 'Viewer schließen' }).click();
  const card = documentCard(page, 'Stromrechnung März');
  await expect(card).toContainText('14.3.2026');
  await expect(card).toContainText('Rechnung');
  await expect(card).toContainText('Wohnung');
  await expect
    .poll(async () => (await page.request.get(`/api/v1/document/${id}`, { headers })).json())
    .toMatchObject({
      name: invoice.name,
      title: 'Stromrechnung März',
      documentDate: '2026-03-14',
      notes: 'Per Lastschrift bezahlt, Ablage erledigt',
      customFields: [{ name: 'Rechnungsnummer', value: 'RE-4711' }],
    });
  await takeScreenshot(page, 'documents-tags');

  const search = page.getByRole('dialog', { name: 'Dokumente suchen' });
  await page.getByRole('button', { name: 'Dokumente suchen' }).first().click();
  for (const term of ['Stromrechnung', 'Wohnung', 'Ablage', 're-4711']) {
    await search.getByPlaceholder('Dokument suchen…').fill('');
    await search.getByPlaceholder('Dokument suchen…').fill(term);
    await expect(search.getByRole('listitem')).toHaveCount(1);
    await expect(search.getByRole('listitem')).toContainText('Stromrechnung März');
  }
});

test('creates, changes and deletes tags', async ({ page }) => {
  await logInAsNewUser(page);
  await openSidebarOnSmallScreen(page);
  await page.getByRole('link', { name: 'Tags' }).click();
  await closeSidebarOnSmallScreen(page);
  await expect(page.getByText('Du hast noch keine Tags.')).toBeVisible();

  const editor = (name: string) => page.getByRole('dialog', { name });
  const createTag = async (name: string, description = '') => {
    await page.getByRole('button', { name: 'Neuer Tag' }).click();
    await editor('Neuer Tag').getByLabel('Name').fill(name);
    await editor('Neuer Tag').getByLabel('Beschreibung').fill(description);
    await editor('Neuer Tag').getByRole('button', { name: 'Erstellen' }).click();
  };
  await createTag('Versicherung', 'Policen und Beitragsrechnungen');
  await expect(editor('Neuer Tag')).toBeHidden();
  await createTag('versicherung');
  await expect(editor('Neuer Tag').getByText('Diesen Tag gibt es schon.')).toBeVisible();
  await editor('Neuer Tag').getByLabel('Name').fill('Auto');
  await editor('Neuer Tag').getByRole('radio', { name: 'Violett' }).check();
  await takeScreenshot(page, 'tag-create');
  await editor('Neuer Tag').getByRole('button', { name: 'Erstellen' }).click();

  const tags = page.getByRole('main').getByRole('listitem');
  await expect(tags).toHaveCount(2);
  await tags.filter({ hasText: 'Auto' }).getByRole('button', { name: 'bearbeiten' }).click();
  await expect(editor('Tag bearbeiten').getByRole('radio', { name: 'Violett' })).toBeChecked();
  await editor('Tag bearbeiten').getByLabel('Name').fill('Fahrzeug');
  await editor('Tag bearbeiten').getByRole('button', { name: 'Speichern' }).click();
  await expect(tags.filter({ hasText: 'Fahrzeug' })).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'tags');

  await tags.filter({ hasText: 'Fahrzeug' }).getByRole('button', { name: 'löschen' }).click();
  await page
    .getByRole('dialog', { name: 'Tag löschen' })
    .getByRole('button', { name: 'Löschen' })
    .click();
  await expect(tags).toHaveCount(1);
  await page.reload();
  await expect(tags).toHaveCount(1);
  await expect(tags).toContainText('Policen und Beitragsrechnungen');
});
