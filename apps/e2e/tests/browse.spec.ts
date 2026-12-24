import { expect, test } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import { expectPageFitsScreen } from './layout.js';
import { closeUploadMessages, documentCard, expectUploaded, fixture, upload } from './library.js';
import { takeScreenshot } from './screenshot.js';

test('gives documents tags and narrows them down', async ({ page }) => {
  const headers = await logInAsNewUser(page);
  for (const name of ['Wohnung', 'Vertrag']) {
    await page.request.post('/api/v1/tags', { headers, data: { name, color: 'blue' } });
  }
  await page.reload();
  await upload(page, fixture('notizen.md'), fixture('mietvertrag.docx'));
  await expectUploaded(page, 'mietvertrag.docx');
  await closeUploadMessages(page);

  const dialog = page.getByRole('dialog', { name: 'Worum geht es?' });
  const addTags = async (file: string, ...names: string[]) => {
    await page.getByRole('button', { name: `Tag für „${file}“ wählen` }).click();
    for (const name of names) {
      await dialog.getByRole('combobox').fill(name);
      await dialog.getByRole('option', { name }).click();
    }
    await dialog.getByRole('button', { name: 'Speichern' }).click();
    await expect(dialog).toBeHidden();
  };
  await addTags('notizen.md', 'Wohnung');
  await addTags('mietvertrag.docx', 'Wohnung', 'Vertrag');

  await page.getByRole('button', { name: 'Wohnung 2' }).click();
  const narrow = page.getByRole('region', { name: 'Weiter eingrenzen' });
  await expect(narrow.getByRole('button')).toHaveCount(1);
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'browse-tag');
  await narrow.getByRole('button', { name: 'Vertrag 1' }).click();

  await expect(page.getByText('1 Ergebnis')).toBeVisible();
  await expect(documentCard(page, 'mietvertrag.docx')).toBeVisible();
  await expect(narrow).toHaveCount(0);
});
