import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { logInAsNewUser } from './auth.js';
import {
  closeSidebarOnSmallScreen,
  expectPageFitsScreen,
  openSidebarOnSmallScreen,
} from './layout.js';
import {
  closeUploadMessages,
  documentCard,
  expectPageContent,
  expectThumbnail,
  expectUploaded,
  fixture,
  openDocument,
  openDocumentMenu,
  upload,
} from './library.js';
import { takeScreenshot } from './screenshot.js';

// Documents go through the real conversion, which takes a few seconds each.
test.setTimeout(120_000);

test('uploads files, creates previews and shows them', async ({ page }) => {
  await logInAsNewUser(page);
  const report = 'Jahresübersicht 2026 (final).pdf';
  const names = [report, 'mietvertrag.docx', 'notizen.md'];

  await upload(
    page,
    fixture('jahresbericht.pdf', report),
    fixture('mietvertrag.docx'),
    fixture('notizen.md'),
  );
  for (const name of names) await expectUploaded(page, name);
  await expect(page.getByText('3 Dokumente gespeichert')).toBeVisible();
  for (const name of names) await expectThumbnail(page, name);
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'documents-uploaded');
  await closeUploadMessages(page);

  const pdf = await openDocument(page, report);
  await expect(pdf.getByText('/ 3', { exact: true })).toBeVisible();
  await expectPageContent(pdf, 'Deckblattwort');
  await takeScreenshot(page, 'viewer-pdf');
  await pdf.getByRole('button', { name: 'Nächste Seite' }).click();
  await expectPageContent(pdf, 'Quartalsgewinn');
  await pdf.getByRole('button', { name: 'Viewer schließen' }).click();
  await expect(pdf).toBeHidden();

  const word = await openDocument(page, 'mietvertrag.docx');
  await expectPageContent(word, 'Kautionszahlung');
  await takeScreenshot(page, 'viewer-word');
  const download = page.waitForEvent('download');
  await word.getByRole('button', { name: 'PDF herunterladen' }).click();
  expect((await download).suggestedFilename()).toBe('mietvertrag.pdf');
  const downloaded = readFileSync(await (await download).path());
  expect(downloaded.subarray(0, 5).toString()).toBe('%PDF-');
});

test('finds documents by name and by content', async ({ page }) => {
  await logInAsNewUser(page);
  await upload(page, fixture('jahresbericht.pdf'), fixture('mietvertrag.docx'));
  await expectThumbnail(page, 'jahresbericht.pdf');
  await expectThumbnail(page, 'mietvertrag.docx');

  const dialog = page.getByRole('dialog', { name: 'Dokumente suchen' });
  const input = dialog.getByPlaceholder('Dokument suchen…');
  const results = dialog.getByRole('listitem');
  await page.getByRole('button', { name: 'Dokumente suchen' }).first().click();

  await input.fill('mietver');
  await expect(results).toHaveCount(1);
  await expect(results).toContainText('mietvertrag.docx');

  await input.fill('gibtesnicht');
  await expect(dialog.getByText('Keine Ergebnisse für „gibtesnicht"')).toBeVisible();

  // The app does not report when the text of a document is ready for search.
  await expect(async () => {
    await input.fill('');
    await input.fill('quartalsgewinn');
    await expect(results).toHaveCount(1, { timeout: 2_000 });
  }).toPass({ timeout: 30_000 });
  await expect(results).toContainText('jahresbericht.pdf');
  await expect(results).toContainText('Inhalt');
  await takeScreenshot(page, 'search');

  // Opens the document at the page with the match and highlights it.
  await results.getByText('jahresbericht.pdf').click();
  const viewer = page.getByRole('dialog', { name: 'Dokument jahresbericht.pdf' });
  await expectPageContent(viewer, 'Quartalsgewinn');
  await expect(viewer.locator('.arcivo-search-hit')).toContainText('Quartalsgewinn');
  await takeScreenshot(page, 'viewer-search');
});

test('recognizes a file that was already uploaded', async ({ page }) => {
  await logInAsNewUser(page);
  await upload(page, fixture('notizen.md'));
  await expectUploaded(page, 'notizen.md');

  await upload(page, fixture('notizen.md', 'kopie.md'));
  await expect(page.getByText('"kopie.md" existiert bereits.')).toBeVisible();
  await takeScreenshot(page, 'upload-duplicate');

  await page.reload();
  await expect(page.getByText('1 Dokument gespeichert')).toBeVisible();
  await expect(documentCard(page, 'notizen.md')).toBeVisible();
  await expect(documentCard(page, 'kopie.md')).toHaveCount(0);
});

test('moves a document to the trash and restores it on upload', async ({ page, isMobile }) => {
  const headers = await logInAsNewUser(page);
  await upload(page, fixture('notizen.md'));
  await expectThumbnail(page, 'notizen.md');
  const id = await onlyDocumentId(page, headers);

  const card = documentCard(page, 'notizen.md');
  if (isMobile) {
    // The buttons on the card appear on hover, which touch screens do not have.
    await expect(card.getByTitle('Löschen')).toBeHidden();
    const menu = await openDocumentMenu(card, 'notizen.md', isMobile);
    await takeScreenshot(page, 'document-menu-button');
    await menu.getByRole('menuitem', { name: 'Löschen' }).click();
  } else {
    await card.hover();
    await card.getByTitle('Löschen').click();
  }
  const dialog = page.getByRole('dialog', { name: 'In den Papierkorb verschieben' });
  await expect(dialog).toContainText('notizen.md');
  await takeScreenshot(page, 'move-to-trash');
  await dialog.getByRole('button', { name: 'Verschieben', exact: true }).click();

  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();
  // The trash still shows the preview, but the document cannot be opened.
  await expectDocumentStatus(page, headers, id, ['', '/file', '/archive'], 404);

  // The document is recognized by its content and keeps its name.
  await upload(page, fixture('notizen.md', 'kopie.md'));
  await expect(
    page.getByText('"notizen.md" wurde aus dem Papierkorb wiederhergestellt.'),
  ).toBeVisible();
  await expect(card).toBeVisible();
  await expectDocumentStatus(page, headers, id, ['', '/file', '/archive', '/thumbnail'], 200);
});

test('restores and permanently deletes documents in the trash', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  await upload(page, fixture('notizen.md'));
  await expectThumbnail(page, 'notizen.md');
  const id = await onlyDocumentId(page, headers);
  const moveToTrash = async () => {
    const response = await page.request.delete(`/api/v1/document/${id}`, { headers });
    expect(response.status()).toBe(204);
  };

  await moveToTrash();
  await openSidebarOnSmallScreen(page);
  await page.getByRole('link', { name: 'Papierkorb' }).click();
  await closeSidebarOnSmallScreen(page);
  const entry = page.getByRole('listitem').filter({ hasText: 'notizen.md' });
  await expect(entry).toContainText('endgültig gelöscht');
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'trash');
  await entry.getByRole('button', { name: 'wiederherstellen' }).click();
  await expect(page.getByText('Der Papierkorb ist leer.')).toBeVisible();
  await expectDocumentStatus(page, headers, id, ['', '/file', '/archive', '/thumbnail'], 200);

  await moveToTrash();
  await page.reload();
  await entry.getByRole('button', { name: 'endgültig löschen' }).click();
  const dialog = page.getByRole('dialog', { name: 'Endgültig löschen' });
  await expect(dialog).toContainText('notizen.md');
  await takeScreenshot(page, 'delete-permanently');
  await dialog.getByRole('button', { name: 'Endgültig löschen' }).click();
  await expect(page.getByText('Der Papierkorb ist leer.')).toBeVisible();
  await expectDocumentStatus(page, headers, id, ['', '/file', '/archive', '/thumbnail'], 404);

  // The checksum is free again.
  await page.goto('/documents/');
  await upload(page, fixture('notizen.md'));
  await expectUploaded(page, 'notizen.md');
});

test('empties the trash', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  await upload(page, fixture('notizen.md'), fixture('mietvertrag.docx'));
  await expectThumbnail(page, 'notizen.md');
  await expectThumbnail(page, 'mietvertrag.docx');
  const response = await page.request.get('/api/v1/document', { headers });
  for (const { id } of (await response.json()) as { id: string }[]) {
    const deleted = await page.request.delete(`/api/v1/document/${id}`, { headers });
    expect(deleted.status()).toBe(204);
  }

  await page.goto('/trash');
  const entries = page.getByRole('main').getByRole('listitem');
  await expect(entries).toHaveCount(2);
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'trash-with-documents');

  const button = page.getByRole('main').getByRole('button', { name: 'Papierkorb leeren' });
  const dialog = page.getByRole('dialog', { name: 'Papierkorb leeren' });
  await button.click();
  await expect(dialog).toContainText('2 Dokumente werden unwiderruflich gelöscht.');
  await takeScreenshot(page, 'empty-trash');
  await dialog.getByRole('button', { name: 'Abbrechen' }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await expect(entries).toHaveCount(2);

  // An error is shown, and the list still contains the documents.
  await page.route('**/api/v1/document/trash', async (route) => {
    if (route.request().method() === 'DELETE') await route.fulfill({ status: 500 });
    else await route.fallback();
  });
  await button.click();
  await dialog.getByRole('button', { name: 'Papierkorb leeren' }).click();
  await expect(page.getByRole('alert')).toHaveText(
    'Der Papierkorb konnte nicht vollständig geleert werden.',
  );
  await expect(entries).toHaveCount(2);
  await page.unroute('**/api/v1/document/trash');

  await button.click();
  await dialog.getByRole('button', { name: 'Papierkorb leeren' }).click();
  await expect(page.getByText('Der Papierkorb ist leer.')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(button).toHaveCount(0);
});

test('rejects images', async ({ page }) => {
  await logInAsNewUser(page);
  await upload(page, {
    name: 'foto.png',
    mimeType: 'image/png',
    buffer: await page.screenshot(),
  });
  await expect(page.getByText(/^Fehler 415: Only documents/)).toBeVisible();
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();
});

type Headers = Awaited<ReturnType<typeof logInAsNewUser>>;

async function onlyDocumentId(page: Page, headers: Headers): Promise<string> {
  const response = await page.request.get('/api/v1/document', { headers });
  const documents = (await response.json()) as { id: string }[];
  expect(documents).toHaveLength(1);
  return documents[0]!.id;
}

async function expectDocumentStatus(
  page: Page,
  headers: Headers,
  id: string,
  paths: string[],
  status: number,
): Promise<void> {
  for (const path of paths) {
    const response = await page.request.get(`/api/v1/document/${id}${path}`, { headers });
    expect(response.status(), `GET document${path}`).toBe(status);
  }
}
