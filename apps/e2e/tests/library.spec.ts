import { expect, test, type Locator, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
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
  openDocumentMenu,
  upload,
  type UploadFile,
} from './library.js';
import { takeScreenshot } from './screenshot.js';

// Documents go through the real conversion, which takes a few seconds each.
test.setTimeout(120_000);

test('shows documents as a list', async ({ page, isMobile }) => {
  await logInAsNewUser(page);
  await upload(page, fixture('jahresbericht.pdf'), fixture('mietvertrag.docx'));
  await expectThumbnail(page, 'jahresbericht.pdf');
  await expectThumbnail(page, 'mietvertrag.docx');
  await closeUploadMessages(page);

  await page.getByTitle('Listenansicht').click();
  const report = page.getByRole('row').filter({ hasText: 'jahresbericht.pdf' });
  const contract = page.getByRole('row').filter({ hasText: 'mietvertrag.docx' });
  if (isMobile) {
    // Small screens have no space for all columns.
    await expect(report.getByText(/^PDF · 27 KB · /)).toBeVisible();
    await expect(contract.getByText(/^Word · /)).toBeVisible();
    const name = (await report.getByTitle('jahresbericht.pdf').boundingBox())!;
    expect(name.width).toBeGreaterThan(150);
  } else {
    await expect(report.getByRole('cell').nth(2)).toHaveText('PDF');
    await expect(report.getByRole('cell').nth(3)).toHaveText('27 KB');
    await expect(contract.getByRole('cell').nth(2)).toHaveText('Word');
  }
  await expect(report.getByAltText('Vorschau')).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'documents-list');

  // The view is remembered.
  await page.reload();
  await expect(report).toBeVisible();

  if (isMobile) {
    const menu = await openDocumentMenu(report, 'jahresbericht.pdf', isMobile);
    await expect(menu.getByRole('menuitem', { name: 'Löschen' })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  } else {
    await report.hover();
    const original = await download(page, report.getByTitle('Original herunterladen'));
    expect(original.name).toBe('jahresbericht.pdf');
    expect(original.content.equals(fixture('jahresbericht.pdf').buffer)).toBe(true);
    // The buttons do not open the document as well.
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }

  await contract.click();
  const viewer = page.getByRole('dialog', { name: 'Dokument mietvertrag.docx' });
  await expectPageContent(viewer, 'Kautionszahlung');
  await viewer.getByRole('button', { name: 'Viewer schließen' }).click();

  await page.getByTitle('Gitteransicht').click();
  await expect(documentCard(page, 'jahresbericht.pdf')).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
});

test('uploads files that are dropped on the page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones cannot drag files into the browser');
  await logInAsNewUser(page);
  const overlay = page.getByText('Dateien hier ablegen');

  // Dragging a piece of text is not an upload.
  await drag(page.getByRole('main'), 'dragenter', []);
  await expect(overlay).toHaveCount(0);

  const files = [fixture('notizen.md'), fixture('protokoll.txt', 'Übersicht März.txt')];
  await drag(page.getByRole('main'), 'dragenter', files);
  await expect(overlay).toBeVisible();
  await takeScreenshot(page, 'drag-and-drop');
  await drag(page.getByRole('presentation').filter({ has: overlay }), 'drop', files);
  await expect(overlay).toHaveCount(0);

  for (const { name } of files) await expectUploaded(page, name);
  await expect(page.getByText('2 Dokumente gespeichert')).toBeVisible();
  for (const { name } of files) await expectThumbnail(page, name);
});

test('shows information about a document', async ({ page, isMobile }) => {
  const headers = await logInAsNewUser(page);
  const file = fixture('protokoll.txt');
  await upload(page, file);
  await expectThumbnail(page, file.name);
  await closeUploadMessages(page);
  const [{ id }] = (await (await page.request.get('/api/v1/document', { headers })).json()) as [
    { id: string },
  ];
  // The app does not report when the text of a document is ready.
  await expect
    .poll(async () => (await page.request.get(`/api/v1/document/${id}`, { headers })).text(), {
      timeout: 30_000,
    })
    .toContain('Dachsanierung');

  const menu = await openDocumentMenu(documentCard(page, file.name), file.name, isMobile);
  await expect(menu).toContainText(file.name);
  await takeScreenshot(page, 'document-menu');
  await menu.getByRole('menuitem', { name: 'Information' }).click();

  const dialog = page.getByRole('dialog', { name: 'Dokumentinformationen' });
  const value = (term: string) =>
    dialog.locator('dt', { hasText: term }).locator('xpath=following-sibling::dd[1]');
  await expect(value('Dateiname')).toHaveText(file.name);
  await expect(value('Typ')).toHaveText('PLAIN');
  await expect(value('Größe')).toHaveText(`${file.buffer.length} B`);
  await expect(value('Dokument-ID')).toHaveText(id);
  const checksum = createHash('sha1').update(file.buffer).digest('hex');
  await expect(value('Prüfsumme')).toHaveText(`sha1:${checksum}`);
  await expect(dialog.getByLabel('Textinhalt')).toHaveValue(/Dachsanierung/);
  await takeScreenshot(page, 'document-info');

  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await expect(dialog).toBeHidden();
});

test('downloads the original file and the archive version', async ({ page, isMobile }) => {
  await logInAsNewUser(page);
  const file = fixture('mietvertrag.docx', 'Mietvertrag für Müller.docx');
  await upload(page, file);
  await expectThumbnail(page, file.name);
  await closeUploadMessages(page);
  const card = documentCard(page, file.name);

  const downloads = [];
  const openMenu = () => openDocumentMenu(card, file.name, isMobile);
  const original = (await openMenu()).getByRole('menuitem', { name: 'Original herunterladen' });
  downloads.push(await download(page, original));
  if (!isMobile) {
    await card.hover();
    downloads.push(await download(page, card.getByTitle('Original herunterladen')));
  }
  for (const { name, content } of downloads) {
    expect(name).toBe(file.name);
    expect(content.equals(file.buffer), 'original file is unchanged').toBe(true);
  }

  const archive = (await openMenu()).getByRole('menuitem', { name: 'Archivversion herunterladen' });
  const { name, content } = await download(page, archive);
  expect(name).toBe('Mietvertrag für Müller.pdf');
  expect(content.subarray(0, 5).toString()).toBe('%PDF-');
});

async function download(page: Page, button: Locator): Promise<{ name: string; content: Buffer }> {
  const started = page.waitForEvent('download');
  await button.click();
  const file = await started;
  return { name: file.suggestedFilename(), content: readFileSync(await file.path()) };
}

/**
 * Playwright cannot drag files in from outside the browser, so this sends the
 * event that the browser would send. Without files it carries text.
 */
async function drag(target: Locator, type: string, files: UploadFile[]): Promise<void> {
  const data = files.map(({ name, buffer }) => ({ name, base64: buffer.toString('base64') }));
  await target.evaluate(
    (element, { type, data }) => {
      const dataTransfer = new DataTransfer();
      if (data.length === 0) dataTransfer.setData('text/plain', 'text');
      for (const { name, base64 } of data) {
        const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
        dataTransfer.items.add(new File([bytes], name));
      }
      element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
    },
    { type, data },
  );
}
