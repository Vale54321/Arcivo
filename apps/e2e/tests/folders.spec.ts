import { expect, test } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import { expectPageFitsScreen, openSidebarOnSmallScreen } from './layout.js';
import {
  closeUploadMessages,
  documentCard,
  expectUploaded,
  fixture,
  openDocumentMenu,
  upload,
} from './library.js';
import { takeScreenshot } from './screenshot.js';

test.setTimeout(60_000);

test('creates folders, files documents and finds them again', async ({ page, isMobile }) => {
  await logInAsNewUser(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Lege deinen ersten Ordner an' })).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'shelf-empty');

  // A suggestion becomes a folder with one tap.
  const shelf = page.getByRole('main').getByRole('list', { name: 'Ordner', exact: true });
  await page.getByRole('button', { name: 'Ordner „Wohnung“ anlegen' }).click();
  await expect(shelf.getByRole('link', { name: 'Wohnung' })).toContainText('Leer');

  // Files that are uploaded here wait to be sorted.
  await upload(page, fixture('notizen.md'), fixture('mietvertrag.docx'));
  await expectUploaded(page, 'mietvertrag.docx');
  await closeUploadMessages(page);
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'shelf');
  await page.getByRole('link', { name: '2 Dokumente sind noch nicht einsortiert' }).click();
  await expect(page.getByRole('heading', { name: 'Nicht einsortiert', level: 1 })).toBeVisible();

  const rent = documentCard(page, 'mietvertrag.docx');
  await rent.getByRole('button', { name: /in einen Ordner legen/ }).click();
  const picker = page.getByRole('dialog', { name: 'In welchen Ordner?' });
  await takeScreenshot(page, 'folder-picker');
  await picker.getByRole('button', { name: 'Wohnung' }).click();
  await expect(rent).toBeHidden();
  await expect(page.getByText('„mietvertrag.docx“ liegt jetzt in „Wohnung“.')).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'document-moved');

  await page.getByRole('button', { name: 'Rückgängig' }).click();
  await expect(rent).toBeVisible();
  const menu = await openDocumentMenu(rent, 'mietvertrag.docx', isMobile);
  await menu.getByRole('menuitem', { name: 'In Ordner legen' }).click();
  await picker.getByRole('button', { name: 'Wohnung' }).click();
  await expect(rent).toBeHidden();

  // The search tells where the document is.
  await page.getByRole('button', { name: 'Dokumente suchen' }).first().click();
  const search = page.getByRole('dialog', { name: 'Dokumente suchen' });
  await search.getByRole('textbox').or(search.getByRole('searchbox')).first().fill('mietvertrag');
  await expect(search.getByRole('listitem')).toContainText('Wohnung');
  await takeScreenshot(page, 'search-with-folder');
  await page.keyboard.press('Escape');

  await openSidebarOnSmallScreen(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Wohnung' }).first().click();
  await expect(page.getByRole('heading', { name: 'Wohnung', level: 1 })).toBeVisible();
  await expect(rent).toBeVisible();
});

test('uploads into a folder in a folder and deletes both', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  const created = await page.request.post('/api/v1/folders', {
    headers,
    data: { name: 'Haus', color: 'green' },
  });
  const { id } = (await created.json()) as { id: string };
  await page.goto(`/documents/?folder=${id}`);

  await page.getByRole('button', { name: 'Unterordner' }).click();
  await page.getByRole('dialog').getByLabel('Name').fill('Strom');
  await page.getByRole('dialog').getByRole('button', { name: 'Erstellen' }).click();
  const below = page.getByRole('list', { name: 'Unterordner' });
  await below.getByRole('link', { name: 'Strom' }).click();
  await expect(page.getByRole('heading', { name: 'Strom', level: 1 })).toBeVisible();

  await upload(page, fixture('notizen.md'));
  await expect(page.getByText('"notizen.md" liegt jetzt in „Haus › Strom“.')).toBeVisible();
  await expect(documentCard(page, 'notizen.md')).toBeVisible();
  await closeUploadMessages(page);

  await page.getByRole('navigation', { name: 'Pfad' }).getByRole('link', { name: 'Haus' }).click();
  await expect(below.getByRole('link', { name: 'Strom' })).toContainText('1 Dokument');
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'folder');

  await page.getByRole('button', { name: 'Ordner löschen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Ordner löschen' });
  await expect(dialog).toContainText('Das Dokument bleibt erhalten');
  await takeScreenshot(page, 'delete-folder');
  await dialog.getByRole('button', { name: 'Löschen' }).click();

  await page.getByRole('link', { name: '1 Dokument ist noch nicht einsortiert' }).click();
  await expect(documentCard(page, 'notizen.md')).toBeVisible();
});
