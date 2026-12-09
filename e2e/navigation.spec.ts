import { expect, test } from '@playwright/test';
import { clearBoardBeforeEach, open, screen, view } from './helpers.ts';

clearBoardBeforeEach();

test('scrolls a scroll box in the chosen screen instead of panning, until its end', async ({ page }) => {
  await open(page);
  // A screen not chosen pans under the wheel (e2e/wheelFocus.spec.ts).
  await page.locator('.device-name').first().click();
  const feed = screen(page, 0).locator('.feed');
  const box = await feed.boundingBox();
  if (!box) throw new Error('feed not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await view(page);

  await page.mouse.wheel(0, 40);
  await expect.poll(() => feed.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await view(page)).toBe(before);

  // At the bottom the box can't move further down, so the next gesture pans the canvas.
  await feed.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(300);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => view(page)).not.toBe(before);
});

test('a wheel over the page outside scroll boxes pans the canvas', async ({ page }) => {
  await open(page);
  const header = await screen(page, 0).locator('.card-header').boundingBox();
  if (!header) throw new Error('header not visible');
  await page.mouse.move(header.x + 10, header.y + 5);
  const before = await view(page);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => view(page)).not.toBe(before);
});

test('lets go of Space-to-pan when the page loses focus', async ({ page }) => {
  await open(page);
  // In Interact mode a click hands focus to the page, so Space goes through the page's handler.
  await page.keyboard.press('i');
  await screen(page, 0).locator('.card-header').click();
  await expect
    .poll(() =>
      screen(page, 0)
        .locator('body')
        .evaluate(() => document.hasFocus()),
    )
    .toBe(true);
  await page.keyboard.down('Space');
  await expect(page.locator('.stage')).toHaveClass(/can-pan/);
  // The key comes up somewhere else (another window): the page only sees blur.
  await screen(page, 0)
    .locator('body')
    .evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(page.locator('.stage')).not.toHaveClass(/can-pan/);
  await page.keyboard.up('Space');
});

test('turns off overscroll so a sideways swipe cannot navigate away', async ({ page }) => {
  await open(page);
  const overscroll = await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorX);
  expect(overscroll).toBe('none');
});
