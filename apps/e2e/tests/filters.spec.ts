import { expect, test, type Page } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import { expectPageFitsScreen, openSidebarOnSmallScreen } from './layout.js';
import {
  closeUploadMessages,
  documentCard,
  expectThumbnail,
  openDocument,
  upload,
} from './library.js';
import { takeScreenshot } from './screenshot.js';

// Documents go through the real conversion, which takes a few seconds each.
test.setTimeout(120_000);

type Headers = Awaited<ReturnType<typeof logInAsNewUser>>;

/** Uploads three documents and describes them through the API. */
async function createDocuments(page: Page, headers: Headers): Promise<void> {
  const text = (name: string, content: string) => ({
    name,
    mimeType: 'text/plain',
    buffer: Buffer.from(content),
  });
  await upload(
    page,
    text('strom.txt', 'Abschlag Strom'),
    text('gas.txt', 'Abschlag Gas'),
    text('zeugnis.txt', 'Arbeitszeugnis'),
  );
  await expect(page.getByText('3 Dokumente gespeichert')).toBeVisible();
  await closeUploadMessages(page);

  const createTag = async (name: string, color: string) => {
    const response = await page.request.post('/api/v1/tags', { headers, data: { name, color } });
    await expect(response).toBeOK();
    return ((await response.json()) as { id: string }).id;
  };
  const home = await createTag('Wohnung', 'green');
  const work = await createTag('Arbeit', 'violet');
  const documents = (await (await page.request.get('/api/v1/document', { headers })).json()) as {
    id: string;
    name: string;
  }[];
  const describe = async (name: string, data: object) => {
    const id = documents.find((document) => document.name === name)?.id;
    await expect(await page.request.patch(`/api/v1/document/${id}`, { headers, data })).toBeOK();
  };
  await describe('strom.txt', { documentDate: '2026-03-14', tagIds: [home] });
  await describe('gas.txt', { documentDate: '2025-11-02', tagIds: [home] });
  await describe('zeugnis.txt', { documentDate: '2026-05-11', tagIds: [work] });
  await page.reload();
  await expect(page.getByText('3 Dokumente gespeichert')).toBeVisible();
}

test('combines filters, keeps them in the URL and saves them', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  await createDocuments(page, headers);
  await expectThumbnail(page, 'strom.txt');

  await page.getByRole('button', { name: 'Filter', exact: true }).click();
  const panel = page.getByRole('dialog', { name: 'Filter' });
  await panel.getByRole('button', { name: 'Wohnung' }).click();
  await expect(panel.getByRole('button', { name: '2 Ergebnisse anzeigen' })).toBeVisible();
  await panel.getByLabel('Dokumentdatum von').fill('2026-01-01');
  await panel.getByLabel('Dokumentdatum von').blur();
  await expect(panel.getByRole('button', { name: '1 Ergebnis anzeigen' })).toBeVisible();
  await takeScreenshot(page, 'filter-panel');
  await panel.getByRole('button', { name: '1 Ergebnis anzeigen' }).click();
  await expect(documentCard(page, 'strom.txt')).toBeVisible();
  await expect(documentCard(page, 'gas.txt')).toBeHidden();
  await expectPageFitsScreen(page);

  // The filter survives a reload and opening a document.
  await page.reload();
  await expect(page.getByText('1 Ergebnis', { exact: true })).toBeVisible();
  await openDocument(page, 'strom.txt');
  await page.keyboard.press('Escape');
  await expect(page.getByText('1 Ergebnis', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Suche speichern' }).click();
  const saved = page.getByRole('dialog', { name: 'Gespeicherte Suchen' });
  await saved.getByLabel('Aktuelle Suche speichern als').fill('Wohnen 2026');
  await saved.getByRole('button', { name: 'Speichern', exact: true }).click();
  await expect(saved.getByRole('link', { name: 'Wohnen 2026' })).toBeVisible();
  await takeScreenshot(page, 'saved-searches');
  await saved.getByRole('button', { name: 'Schließen' }).click();

  await page.getByRole('button', { name: 'Filter „Wohnung“ entfernen' }).click();
  await expect(page.getByText('2 Ergebnisse', { exact: true })).toBeVisible();
  await page.goBack();
  await expect(page.getByText('1 Ergebnis', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Alles zurücksetzen' }).click();
  await expect(page.getByText('3 Dokumente gespeichert')).toBeVisible();

  // The saved search brings back the whole filter.
  await openSidebarOnSmallScreen(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Wohnen 2026' }).click();
  await expect(page.getByText('1 Ergebnis', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter „Wohnung“ entfernen' })).toBeVisible();
  await expect(documentCard(page, 'strom.txt')).toBeVisible();
});

test('filters by text and tag, and manages saved searches', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  await createDocuments(page, headers);

  const field = page.getByRole('searchbox', { name: 'Dokumente filtern' });
  await field.pressSequentially('zeugnis');
  await expect(page.getByText('1 Ergebnis', { exact: true })).toBeVisible();
  await expect(field).toHaveValue('zeugnis');
  await field.fill('gibt es nicht');
  await page.getByRole('button', { name: 'Alle Dokumente anzeigen' }).click();
  await expect(field).toHaveValue('');
  await documentCard(page, 'gas.txt').getByRole('button', { name: 'Wohnung' }).click();
  await expect(page.getByText('2 Ergebnisse', { exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Sortierung' }).selectOption('Älteste zuerst');
  await expect(page.getByRole('main').getByRole('listitem').first()).toContainText('gas.txt');

  await page.getByRole('button', { name: 'Suche speichern' }).click();
  const saved = page.getByRole('dialog', { name: 'Gespeicherte Suchen' });
  await saved.getByLabel('Aktuelle Suche speichern als').fill('Wohnen');
  await saved.getByRole('button', { name: 'Speichern', exact: true }).click();
  await saved.getByRole('button', { name: '„Wohnen“ umbenennen' }).click();
  await saved.getByLabel('Neuer Name').fill('Zuhause');
  await saved.getByRole('button', { name: 'Umbenennen' }).click();
  await expect(saved.getByRole('link', { name: 'Zuhause' })).toContainText('Älteste zuerst');
  await saved.getByRole('button', { name: '„Zuhause“ löschen' }).click();
  await saved.getByRole('button', { name: 'Löschen', exact: true }).click();
  await expect(saved.getByText('Du hast noch keine Suche gespeichert.')).toBeVisible();
});
