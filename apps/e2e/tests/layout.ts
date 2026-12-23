import { expect, type Page } from '@playwright/test';

/** Fails if the page or its main area is wider than the screen. */
export async function expectPageFitsScreen(page: Page): Promise<void> {
  const overflowing = () =>
    page
      .locator('html, main')
      .evaluateAll((elements) =>
        elements
          .filter((element) => element.scrollWidth > element.clientWidth)
          .map((element) => `${element.tagName}: ${element.scrollWidth} > ${element.clientWidth}`),
      );
  await expect.poll(overflowing, { message: 'content is wider than the screen' }).toEqual([]);
}

/**
 * Small screens hide the sidebar behind a menu button. Opens it there and
 * returns true; does nothing on large screens, where it is always visible.
 */
export async function openSidebarOnSmallScreen(page: Page): Promise<boolean> {
  const menuButton = page.getByRole('button', { name: 'Open sidebar' });
  if (!(await menuButton.isVisible())) return false;
  await menuButton.click();
  await expect(page.getByRole('button', { name: 'Close sidebar' })).toBeInViewport({ ratio: 1 });
  return true;
}

/**
 * Closes the sidebar if it is open on a small screen. It does not close by
 * itself when one of its links is used.
 */
export async function closeSidebarOnSmallScreen(page: Page): Promise<void> {
  const closeButton = page.getByRole('button', { name: 'Close sidebar' });
  // The closed sidebar is only moved off the screen, so it counts as visible.
  const isOnScreen = await closeButton.evaluateAll((buttons) =>
    buttons.some((button) => button.getBoundingClientRect().right > 0),
  );
  if (!isOnScreen) return;
  await closeButton.click();
  await expect(closeButton).not.toBeInViewport();
}
