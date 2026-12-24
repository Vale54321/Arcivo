import { expect, test } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import { documentCard, expectThumbnail, fixture, upload } from './library.js';
import { takeScreenshot } from './screenshot.js';

// Conversion happens on the server, so playwright.config.ts runs this file in
// one browser only.
test.setTimeout(120_000);

for (const [file, text] of [
  ['jahresbericht.pdf', 'Schlusskapitel'],
  ['mietvertrag.docx', 'Kautionszahlung'],
  ['brief.odt', 'Kündigungsbestätigung'],
  ['haushalt.xlsx', 'Stromabschlag'],
  ['notizen.md', 'Haferflocken'],
  ['bestellung.html', 'Bestellbestätigung'],
  ['protokoll.txt', 'Nächster Termin'],
  ['umsaetze.csv', 'Empfänger'],
] as const) {
  test(`converts ${file} to PDF/A and reads its text`, async ({ page }) => {
    const headers = await logInAsNewUser(page);
    const original = fixture(file);
    await upload(page, original);
    await expectThumbnail(page, file);

    const [document] = (await (await page.request.get('/api/v1/document', { headers })).json()) as [
      { id: string },
    ];
    const url = `/api/v1/document/${document.id}`;

    const archive = await (await page.request.get(`${url}/archive`, { headers })).body();
    expect(archive.subarray(0, 5).toString()).toBe('%PDF-');
    expect(archive.includes('pdfaid:part'), 'archive is marked as PDF/A').toBe(true);

    const stored = await (await page.request.get(`${url}/file`, { headers })).body();
    expect(stored.equals(original.buffer), 'original file is unchanged').toBe(true);

    const textContent = async () =>
      ((await (await page.request.get(url, { headers })).json()) as { textContent: string })
        .textContent;
    await expect.poll(textContent, { timeout: 30_000 }).toContain(text);
  });
}

test('reports a broken PDF and tries it again', async ({ page }) => {
  await logInAsNewUser(page);
  await upload(page, {
    name: 'kaputt.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('this is not a PDF'),
  });
  const card = documentCard(page, 'kaputt.pdf');
  await expect(card.getByTitle('Vorschau konnte nicht erstellt werden')).toBeVisible({
    timeout: 60_000,
  });
  await takeScreenshot(page, 'preview-failed');

  // The failure is saved, so it is still there after a reload and can be filtered.
  await page.goto('/documents/?state=failed');
  const retry = card.getByRole('button', { name: 'kaputt.pdf erneut verarbeiten' });
  await retry.click();
  await expect(card.getByTitle('Vorschau wird erstellt')).toBeVisible();
  await expect(retry).toBeVisible({ timeout: 60_000 });
});
