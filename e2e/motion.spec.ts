import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, middle, open, screen } from './helpers.ts';

clearBoardBeforeEach();

/** How fast the fixture's endless animation is going in screen 0: 0 while the canvas holds it still. */
const rate = (page: Page) =>
  screen(page, 0)
    .locator('.live')
    .evaluate((el) => el.getAnimations()[0]?.playbackRate);

const leaveTheScreen = async (page: Page) => {
  const toolbar = await middle(page, '.toolbar');
  await page.mouse.move(toolbar.x, toolbar.y);
};

test('holds a screen’s endless motion still until the screen is in use', async ({ page }) => {
  await open(page);
  await expect.poll(() => rate(page)).toBe(0);

  // Pointing at the screen lets it move, and leaving stops it again.
  await screen(page, 0).locator('.card-header').hover();
  await expect.poll(() => rate(page)).toBe(1);
  await leaveTheScreen(page);
  await expect.poll(() => rate(page)).toBe(0);

  // Something selected in it keeps it moving while the pointer is on the panel.
  await screen(page, 0).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await leaveTheScreen(page);
  await page.waitForTimeout(300);
  expect(await rate(page)).toBe(1);
});

test('lets every screen move when asked to', async ({ page }) => {
  await open(page);
  await expect.poll(() => rate(page)).toBe(0);

  await page.getByRole('button', { name: 'Show or hide' }).click();
  const everywhere = page.getByRole('menuitemcheckbox', { name: 'Motion in every screen' });
  await everywhere.click();
  await expect(everywhere).toHaveAttribute('aria-checked', 'true');
  await expect.poll(() => rate(page)).toBe(1);

  await everywhere.click();
  await expect.poll(() => rate(page)).toBe(0);
});
