import { expect, type Locator, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

export interface UploadFile {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

// Gotenberg starts LibreOffice for the first document, which takes a while.
const PROCESSING_TIMEOUT = 60_000;

/** Reads a file from `fixtures`, optionally under another name. */
export function fixture(file: string, name = basename(file)): UploadFile {
  // The app decides by the file name and ignores this type.
  const mimeType = 'application/octet-stream';
  return { name, mimeType, buffer: readFileSync(`fixtures/${file}`) };
}

/** Uploads files the way a person does: upload button, then file dialog. */
export async function upload(page: Page, ...files: UploadFile[]): Promise<void> {
  const fileChooser = page.waitForEvent('filechooser');
  // The last button in the header. On phones it has only an icon and no name.
  await page.getByRole('banner').getByRole('button').last().click();
  await (await fileChooser).setFiles(files);
}

export async function expectUploaded(page: Page, name: string): Promise<void> {
  await expect(page.getByText(`"${name}" erfolgreich hochgeladen!`)).toBeVisible();
}

/** The messages stay until they are closed and cover documents on phones. */
export async function closeUploadMessages(page: Page): Promise<void> {
  const closeButtons = page.getByRole('button', { name: 'Schließen', exact: true });
  for (let open = await closeButtons.count(); open > 0; open -= 1) {
    await closeButtons.first().click();
    await expect(closeButtons).toHaveCount(open - 1);
  }
}

/** The card of a document in the grid. */
export function documentCard(page: Page, name: string): Locator {
  return page.getByRole('listitem').filter({ has: page.getByTitle(name, { exact: true }) });
}

/**
 * Waits until the document is converted and its preview image is on the screen.
 * The page is not reloaded, so this also checks the live update.
 */
export async function expectThumbnail(page: Page, name: string): Promise<void> {
  const image = documentCard(page, name).getByAltText('Vorschau');
  await expect(image).toBeVisible({ timeout: PROCESSING_TIMEOUT });
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth), {
      message: `preview image of ${name} is loaded`,
    })
    .toBeGreaterThan(0);
}

export async function openDocument(page: Page, name: string): Promise<Locator> {
  await documentCard(page, name).getByTitle('Archivversion öffnen').click();
  const viewer = page.getByRole('dialog', { name: `Dokument ${name}` });
  await expect(viewer).toBeVisible();
  return viewer;
}

/** Checks that the PDF page is drawn and contains the text. */
export async function expectPageContent(viewer: Locator, text: string): Promise<void> {
  await expect(viewer.locator('.pdf-text-layer')).toContainText(text);
  const darkPixels = () =>
    viewer.locator('canvas').evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height);
      let count = 0;
      for (let index = 0; index < data.length; index += 4) {
        if (data[index]! + data[index + 1]! + data[index + 2]! < 300) count += 1;
      }
      return count;
    });
  await expect.poll(darkPixels, { message: 'text is drawn on the page' }).toBeGreaterThan(100);
}
