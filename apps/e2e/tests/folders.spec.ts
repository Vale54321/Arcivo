import { expect, test } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import {
  closeSidebarOnSmallScreen,
  expectPageFitsScreen,
  openSidebarOnSmallScreen,
} from './layout.js';
import { closeUploadMessages, documentCard, openDocumentMenu, upload } from './library.js';
import { takeScreenshot } from './screenshot.js';

// Documents go through the real conversion, which takes a few seconds each.
test.setTimeout(120_000);

const text = (name: string, content: string) => ({
  name,
  mimeType: 'text/plain',
  buffer: Buffer.from(content),
});

test('puts documents into folders that fill themselves', async ({ page, isMobile }) => {
  const headers = await logInAsNewUser(page);
  await upload(page, text('strom.txt', 'Stadtwerke Abschlag'), text('zeugnis.txt', 'Zeugnis'));
  await expect(page.getByText('2 Dokumente gespeichert')).toBeVisible();
  await closeUploadMessages(page);

  const openShelf = async () => {
    await openSidebarOnSmallScreen(page);
    await page.getByRole('navigation').getByRole('link', { name: 'Ordner', exact: true }).click();
    await closeSidebarOnSmallScreen(page);
    await expect(page.getByRole('heading', { name: 'Ordner', exact: true })).toBeVisible();
  };
  const folder = (name: string) => page.getByRole('main').getByRole('link', { name });
  const createFolder = async (name: string, content?: string) => {
    await page.getByRole('button', { name: 'Neuer Ordner' }).click();
    const dialog = page.getByRole('dialog', { name: 'Neuer Ordner' });
    await dialog.getByLabel('Name').fill(name);
    if (content) {
      await dialog.getByRole('radio', { name: 'Alles, worin ein Text vorkommt' }).check();
      await dialog.getByRole('textbox', { name: 'Text' }).fill(content);
    }
    await dialog.getByRole('button', { name: 'Erstellen' }).click();
    await expect(dialog).toBeHidden();
  };

  // One folder finds its document by itself, the other one waits for documents.
  await openShelf();
  await expect(page.getByText('2 Dokumente haben noch keinen Tag')).toBeVisible();
  await createFolder('Wohnung');
  await createFolder('Energie', 'Stadtwerke');
  await expect(folder('Wohnung')).toContainText('0 Dokumente');
  await expect(async () => {
    await page.reload();
    await expect(folder('Energie')).toContainText('1 Dokument', { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });

  // The same document goes into a second folder.
  await page.getByText('2 Dokumente haben noch keinen Tag').click();
  if (isMobile) {
    await openDocumentMenu(documentCard(page, 'strom.txt'), 'strom.txt', isMobile);
    await page.getByRole('menuitem', { name: 'In Ordner legen' }).click();
    const picker = page.getByRole('dialog', { name: 'In Ordner legen' });
    await picker.getByRole('button', { name: 'Wohnung' }).click();
    await expect(picker.getByRole('button', { name: 'Wohnung' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await picker.getByRole('button', { name: 'Fertig' }).click();
  } else {
    const target = page.getByRole('navigation').getByRole('link', { name: 'Wohnung' });
    const title = documentCard(page, 'strom.txt').getByTitle('strom.txt', { exact: true });
    await title.dragTo(target);
    await expect(page.getByText('„strom.txt“ liegt jetzt in „Wohnung“.')).toBeVisible();
    await expect(documentCard(page, 'strom.txt')).toBeHidden();
    await page.getByRole('button', { name: 'Rückgängig' }).click();
    await expect(documentCard(page, 'strom.txt')).toBeVisible();
    await title.dragTo(target);
  }
  await expect(documentCard(page, 'strom.txt')).toBeHidden();

  // An upload into the open folder lands there as well.
  await openShelf();
  await expect(folder('Energie')).toContainText('1 Dokument');
  await expect(folder('Wohnung')).toContainText('1 Dokument');
  await folder('Wohnung').click();
  await expect(page.getByRole('heading', { name: 'Wohnung' })).toBeVisible();
  await upload(page, text('miete.txt', 'Miete'));
  await expect(documentCard(page, 'miete.txt')).toBeVisible();
  await closeUploadMessages(page);

  // The years come from the dates of the documents.
  const documents = (await (await page.request.get('/api/v1/document', { headers })).json()) as {
    id: string;
    name: string;
  }[];
  const id = documents.find(({ name }) => name === 'miete.txt')?.id;
  const data = { documentDate: '2019-05-01' };
  await expect(await page.request.patch(`/api/v1/document/${id}`, { headers, data })).toBeOK();
  await page.reload();
  await page.getByRole('button', { name: '2019' }).click();
  await expect(documentCard(page, 'strom.txt')).toBeHidden();
  await expect(documentCard(page, 'miete.txt')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Wohnung' })).toBeVisible();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'folder-year');
  await page.getByRole('button', { name: 'Alle Jahre' }).click();
  await expect(documentCard(page, 'strom.txt')).toBeVisible();

  // Deleting a folder keeps the documents and their tags.
  await openShelf();
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'folders');
  await page.getByRole('button', { name: 'Verwalten' }).click();
  const manage = page.getByRole('dialog', { name: 'Ordner verwalten' });
  await manage.getByRole('button', { name: '„Wohnung“ löschen' }).click();
  await manage.getByRole('button', { name: 'Löschen', exact: true }).click();
  await manage.getByRole('button', { name: 'Schließen' }).click();
  await expect(folder('Wohnung')).toBeHidden();
  await page.getByRole('button', { name: 'Ordner für „Wohnung“ erstellen' }).click();
  await expect(folder('Wohnung')).toContainText('2 Dokumente');
});
