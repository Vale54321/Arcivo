import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { logInAsNewUser } from './auth.js';
import { expectPageFitsScreen } from './layout.js';
import {
  closeUploadMessages,
  documentCard,
  expectPageContent,
  expectThumbnail,
  expectUploaded,
  fixture,
  openDocument,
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

test('deletes a document', async ({ page, isMobile }, testInfo) => {
  test.skip(
    testInfo.project.name === 'iphone',
    'the app offers no way to delete on an iPhone: no hover, and Safari has no long press menu event',
  );
  const headers = await logInAsNewUser(page);
  await upload(page, fixture('notizen.md'));
  await expectThumbnail(page, 'notizen.md');
  const [document] = (await (await page.request.get('/api/v1/document', { headers })).json()) as [
    { id: string },
  ];

  const card = documentCard(page, 'notizen.md');
  if (isMobile) {
    // The buttons on the card appear on hover, which touch screens do not have.
    // A right click stands for the long press on Android.
    await card.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Löschen' }).click();
  } else {
    await card.hover();
    await card.getByTitle('Löschen').click();
  }
  const dialog = page.getByRole('dialog', { name: 'Dokument löschen' });
  await expect(dialog).toContainText('notizen.md');
  await takeScreenshot(page, 'delete');
  await dialog.getByRole('button', { name: 'Löschen' }).click();

  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('0 Dokumente gespeichert')).toBeVisible();
  for (const file of ['', '/file', '/archive', '/thumbnail']) {
    const response = await page.request.get(`/api/v1/document/${document.id}${file}`, { headers });
    expect(response.status(), `GET document${file}`).toBe(404);
  }

  // The checksum is free again.
  await upload(page, fixture('notizen.md'));
  await expectUploaded(page, 'notizen.md');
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
