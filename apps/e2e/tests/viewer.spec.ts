import { expect, test, type Locator, type Page } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import {
  closeUploadMessages,
  documentCard,
  expectPageContent,
  expectThumbnail,
  fixture,
  openDocument,
  upload,
} from './library.js';
import { takeScreenshot } from './screenshot.js';

// Documents go through the real conversion, which takes a few seconds each.
test.setTimeout(120_000);

// Three A4 pages in portrait format.
const REPORT = 'jahresbericht.pdf';
// The width of A4 in points, times the scale that the viewer uses for 100%.
const FULL_WIDTH = 595.3 * 1.25;

test('zooms and rotates a PDF', async ({ page, isMobile }) => {
  const viewer = await openReport(page);
  const zoom = viewer.getByTitle('Originalgröße');
  await expect(zoom).toHaveText('Höhe');

  // Zooming continues from the size on the screen and does not jump to 100%.
  const fittedToHeight = Math.round(((await pageSize(viewer)).width / FULL_WIDTH) * 100);
  await viewer.getByRole('button', { name: 'Vergrößern' }).click();
  await expectZoom(viewer, fittedToHeight + 25);

  await zoom.click();
  await expect(zoom).toHaveText('100%');
  await expectPageWidth(viewer, FULL_WIDTH);

  await viewer.getByRole('button', { name: 'Vergrößern' }).click();
  await expect(zoom).toHaveText('125%');
  await expectPageWidth(viewer, FULL_WIDTH * 1.25);
  await expectPageContent(viewer, 'Deckblattwort');
  await viewer.getByRole('button', { name: 'Verkleinern' }).click();
  await viewer.getByRole('button', { name: 'Verkleinern' }).click();
  await expect(zoom).toHaveText('75%');
  await expectPageWidth(viewer, FULL_WIDTH * 0.75);

  if (!isMobile) {
    await page.keyboard.press('Control+0');
    await expect(zoom).toHaveText('100%');
    await page.keyboard.press('Control++');
    await expect(zoom).toHaveText('125%');
    await page.keyboard.press('Control+-');
    await expect(zoom).toHaveText('100%');
  }

  await viewer.getByRole('button', { name: 'An Breite anpassen' }).click();
  await expect(zoom).toHaveText('Breite');
  // The page keeps a margin of 20 pixels on both sides.
  const { width } = (await viewer.boundingBox())!;
  await expect
    .poll(async () => Math.abs((await pageSize(viewer)).width - (width - 40)))
    .toBeLessThan(20);
  const portrait = await pageSize(viewer);

  if (!isMobile) {
    const fittedToWidth = Math.round((portrait.width / FULL_WIDTH) * 100);
    expect(fittedToWidth).toBeGreaterThan(110);
    await viewer.locator('.pdf-text-layer').hover();
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, 100);
    await page.keyboard.up('Control');
    await expectZoom(viewer, fittedToWidth - 10);
    await viewer.getByRole('button', { name: 'An Breite anpassen' }).click();
    await expect(zoom).toHaveText('Breite');
  }

  const rotate = viewer.getByRole('button', { name: 'Im Uhrzeigersinn drehen' });
  await rotate.click();
  await expect
    .poll(async () => {
      const size = await pageSize(viewer);
      return size.width / size.height;
    })
    .toBeCloseTo(Math.SQRT2, 1);
  await expectPageContent(viewer, 'Deckblattwort');
  await takeScreenshot(page, 'viewer-rotated');
  for (let turn = 0; turn < 3; turn += 1) await rotate.click();
  await expect
    .poll(async () => Math.abs((await pageSize(viewer)).height - portrait.height))
    .toBeLessThan(2);
  await expectPageContent(viewer, 'Deckblattwort');
});

test('jumps to a page of a PDF', async ({ page }) => {
  const viewer = await openReport(page);
  const pageNumber = viewer.getByRole('spinbutton');
  const previous = viewer.getByRole('button', { name: 'Vorherige Seite' });
  const next = viewer.getByRole('button', { name: 'Nächste Seite' });
  await expect(pageNumber).toHaveValue('1');
  await expect(previous).toBeDisabled();

  await pageNumber.fill('3');
  await pageNumber.press('Enter');
  await expectPageContent(viewer, 'Schlusskapitel');
  await expect(next).toBeDisabled();

  await previous.click();
  await expect(pageNumber).toHaveValue('2');
  await expectPageContent(viewer, 'Quartalsgewinn');

  // There is no page 99, so the last one opens.
  await pageNumber.fill('99');
  await pageNumber.press('Enter');
  await expect(pageNumber).toHaveValue('3');
  await expectPageContent(viewer, 'Schlusskapitel');
  // Also when the last page is already open.
  await pageNumber.fill('99');
  await pageNumber.press('Enter');
  await expect(pageNumber).toHaveValue('3');
});

test('searches inside a PDF', async ({ page, isMobile }) => {
  const viewer = await openReport(page);
  if (isMobile) await viewer.getByRole('button', { name: 'PDF durchsuchen' }).click();
  else await page.keyboard.press('Control+f');
  const input = viewer.getByPlaceholder('Im Dokument suchen');
  const hits = viewer.locator('.arcivo-search-hit');
  await expect(viewer.getByText('Suchbegriff eingeben')).toBeVisible();

  // Upper and lower case do not matter.
  await input.fill('QUARTALSGEWINN');
  await expect(viewer.getByText('1 von 1', { exact: true })).toBeVisible();
  await expectPageContent(viewer, 'Quartalsgewinn');
  await expect(hits).toContainText('Quartalsgewinn');

  await input.fill('gibtesnicht');
  await expect(viewer.getByText('Keine Treffer')).toBeVisible();
  await expect(hits).toHaveCount(0);

  // Every page has this word once. After the last match comes the first one.
  await input.fill('Stichwort');
  await expect(viewer.getByText('1 von 3', { exact: true })).toBeVisible();
  await expect(viewer.getByRole('button', { name: /^Seite \d/ })).toHaveCount(3);
  await expectPageContent(viewer, 'Deckblattwort');
  await takeScreenshot(page, 'viewer-search-results');
  await viewer.getByRole('button', { name: 'Nächster Treffer' }).click();
  await expect(viewer.getByText('2 von 3', { exact: true })).toBeVisible();
  await expectPageContent(viewer, 'Quartalsgewinn');
  await input.press('Enter');
  await expectPageContent(viewer, 'Schlusskapitel');
  await input.press('Enter');
  await expectPageContent(viewer, 'Deckblattwort');
  await viewer.getByRole('button', { name: 'Vorheriger Treffer' }).click();
  await expect(viewer.getByText('3 von 3', { exact: true })).toBeVisible();
  await expectPageContent(viewer, 'Schlusskapitel');
  await viewer.getByRole('button', { name: /^Seite 2/ }).click();
  await expectPageContent(viewer, 'Quartalsgewinn');
  await expect(hits).toContainText('Stichwort');

  await viewer.getByRole('button', { name: 'Suche schließen' }).click();
  await expect(input).toBeHidden();
  await expect(hits).toHaveCount(0);

  // The word is still there and is searched again.
  await viewer.getByRole('button', { name: 'PDF durchsuchen' }).click();
  await expect(input).toHaveValue('Stichwort');
  await expect(viewer.getByText('1 von 3', { exact: true })).toBeVisible();
  await expect(hits).toContainText('Stichwort');
});

test('closes a PDF with the Escape key', async ({ page, isMobile }) => {
  test.skip(isMobile, 'phones have no Escape key');
  const viewer = await openReport(page);
  await page.keyboard.press('Control+f');
  const input = viewer.getByPlaceholder('Im Dokument suchen');
  await expect(input).toBeFocused();

  // The first press closes only the search.
  await page.keyboard.press('Escape');
  await expect(input).toBeHidden();
  await expect(viewer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toBeHidden();
});

test('opens a PDF in a new tab', async ({ page, context }) => {
  const viewer = await openReport(page);
  const opened = context.waitForEvent('page');
  await viewer.getByRole('button', { name: 'In neuem Tab öffnen' }).click();
  const tab = await opened;
  await expect(tab).toHaveURL(/\/documents\/[0-9a-f-]{36}\/$/);

  const opensInTab = async () => {
    const document = tab.getByRole('dialog', { name: `Dokument ${REPORT}` });
    await expectPageContent(document, 'Deckblattwort');
    return document;
  };
  await opensInTab();
  await takeScreenshot(tab, 'viewer-new-tab');
  await tab.reload();
  const document = await opensInTab();

  await document.getByRole('button', { name: 'Viewer schließen' }).click();
  await expect(document).toBeHidden();
  await expect(documentCard(tab, REPORT)).toBeVisible();
});

async function openReport(page: Page): Promise<Locator> {
  await logInAsNewUser(page);
  await upload(page, fixture(REPORT));
  await expectThumbnail(page, REPORT);
  await closeUploadMessages(page);
  const viewer = await openDocument(page, REPORT);
  await expectPageContent(viewer, 'Deckblattwort');
  return viewer;
}

async function pageSize(viewer: Locator): Promise<{ width: number; height: number }> {
  return (await viewer.locator('canvas').boundingBox())!;
}

/** Allows one percent, because the browser rounds the size of the page. */
async function expectZoom(viewer: Locator, percent: number): Promise<void> {
  const shown = async () => parseInt(await viewer.getByTitle('Originalgröße').innerText());
  await expect.poll(async () => Math.abs((await shown()) - percent)).toBeLessThanOrEqual(1);
  await expectPageWidth(viewer, (FULL_WIDTH * (await shown())) / 100);
}

async function expectPageWidth(viewer: Locator, width: number): Promise<void> {
  await expect
    .poll(async () => Math.abs((await pageSize(viewer)).width - width), {
      message: `page is ${width} pixels wide`,
    })
    .toBeLessThan(2);
}
