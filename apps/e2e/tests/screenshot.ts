import { expect, test, type Page } from '@playwright/test';

/**
 * Saves a screenshot for people to look at, for example in a pull request. It
 * is not compared with anything. CI uploads all of them after every run.
 */
export async function takeScreenshot(page: Page, name: string): Promise<void> {
  const { project } = test.info();
  const path = `artifacts/screenshots/${name}-${project.name}.png`;
  // The splash screen covers the page for a moment after every full load.
  await expect(page.locator('#arcivo-splash')).toHaveCount(0);
  // Skeletons and spinners: show the finished page.
  await expect(page.locator('.animate-pulse:visible, .animate-spin:visible')).toHaveCount(0);
  await page.screenshot({ path, animations: 'disabled' });
  await test.info().attach(name, { path, contentType: 'image/png' });
}
