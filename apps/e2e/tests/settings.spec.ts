import { expect, test, type Page } from '@playwright/test';
import { logInAsNewUser } from './auth.js';
import {
  closeSidebarOnSmallScreen,
  expectPageFitsScreen,
  openSidebarOnSmallScreen,
} from './layout.js';
import { takeScreenshot } from './screenshot.js';

test('switches between light, dark and system appearance', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await logInAsNewUser(page);
  await openSettings(page);
  const theme = page.getByLabel('Erscheinungsbild', { exact: true });
  await expect(theme).toHaveText('System');
  await expectDark(page, false);

  await choose(page, 'Erscheinungsbild', 'Dunkel');
  await expect(theme).toHaveText('Dunkel');
  await expectDark(page, true);
  await expectPageFitsScreen(page);
  await takeScreenshot(page, 'settings-dark');
  await page.reload();
  await expect(theme).toHaveText('Dunkel');
  await expectDark(page, true);

  // The choice wins over the system.
  await page.emulateMedia({ colorScheme: 'dark' });
  await choose(page, 'Erscheinungsbild', 'Hell');
  await expectDark(page, false);
  await takeScreenshot(page, 'settings-light');
  await page.reload();
  await expect(theme).toHaveText('Hell');
  await expectDark(page, false);

  // "System" follows the system, also while the app is open.
  await choose(page, 'Erscheinungsbild', 'System');
  await expectDark(page, true);
  await page.emulateMedia({ colorScheme: 'light' });
  await expectDark(page, false);
});

test('says what the appearance button does next', async ({ page }) => {
  await logInAsNewUser(page);
  const button = page.getByRole('banner').getByRole('button', { name: /Erscheinungsbild/ });
  await expect(button).toHaveAccessibleName('Helles Erscheinungsbild verwenden');
  await button.click();
  await expect(button).toHaveAccessibleName('Dunkles Erscheinungsbild verwenden');
  await button.click();
  await expectDark(page, true);
  await expect(button).toHaveAccessibleName('Erscheinungsbild des Systems verwenden');
  await button.click();
  await expect(button).toHaveAccessibleName('Helles Erscheinungsbild verwenden');
});

test('opens the documents in the chosen view', async ({ page }) => {
  await logInAsNewUser(page);
  const table = page.getByRole('table');
  await expect(table).toHaveCount(0);

  await openSettings(page);
  await expect(page.getByLabel('Standardansicht')).toHaveText('Raster');
  await choose(page, 'Standardansicht', 'Liste');
  await expect(page.getByLabel('Standardansicht')).toHaveText('Liste');
  await page.goto('/documents/');
  await expect(table).toBeVisible();

  await openSettings(page);
  await expect(page.getByLabel('Standardansicht')).toHaveText('Liste');
  await choose(page, 'Standardansicht', 'Raster');
  await page.goto('/documents/');
  await expect(page.getByText('Noch keine Dokumente vorhanden.')).toBeVisible();
  await expect(table).toHaveCount(0);
});

async function openSettings(page: Page): Promise<void> {
  await openSidebarOnSmallScreen(page);
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page.getByRole('heading', { name: 'Einstellungen', level: 1 })).toBeVisible();
  await closeSidebarOnSmallScreen(page);
}

async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option }).click();
  await expect(page.getByRole('listbox')).toHaveCount(0);
}

/** Checks the color that is really on the screen, not only the setting. */
async function expectDark(page: Page, dark: boolean): Promise<void> {
  const brightness = () =>
    page.getByRole('banner').evaluate((element) => {
      const context = document.createElement('canvas').getContext('2d')!;
      context.fillStyle = getComputedStyle(element).backgroundColor;
      context.fillRect(0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data[0]!;
    });
  const check = expect.poll(brightness, { message: 'brightness of the header' });
  if (dark) await check.toBeLessThan(60);
  else await check.toBeGreaterThan(200);
}
