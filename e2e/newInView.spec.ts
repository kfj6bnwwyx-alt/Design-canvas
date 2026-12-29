import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open, screenSettled } from './helpers.ts';

clearBoardBeforeEach();

/** Zoom in as far as the board goes, on the middle of the stage. */
async function zoomRightIn(page: Page) {
  const area = await page.locator('main.stage').boundingBox();
  if (!area) throw new Error('no stage');
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await page.keyboard.down('ControlOrMeta');
  for (let i = 0; i < 12; i++) await page.mouse.wheel(0, -60);
  await page.keyboard.up('ControlOrMeta');
  await expect(page.getByRole('button', { name: 'Zoom, 400%' })).toBeVisible();
  await screenSettled(page, 0);
}

/** How far the browser has the stage, or anything the stage is in, scrolled. */
const scrolled = (page: Page) =>
  page.evaluate(() => {
    let furthest = 0;
    for (let el = document.querySelector('main.stage'); el; el = el.parentElement)
      furthest = Math.max(furthest, el.scrollTop, el.scrollLeft);
    return furthest;
  });

for (const { what, key, item, field, words } of [
  { what: 'notes', key: 'n', item: '.note', field: '.note-editor', words: 'seen' },
  { what: 'headings', key: 'Shift+H', item: '.heading', field: '.heading-input', words: 'Seen' },
]) {
  // The field takes the focus before the camera has brought it in, and a browser that scrolls to show what is focused or
  // typed in moves the board as well as the camera does, which leaves it out of sight by the difference.
  test(`${what} added quickly while zoomed in are brought into view by the board alone`, async ({ page }) => {
    await open(page);
    await zoomRightIn(page);
    const items = page.locator(item);
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press(key);
      await expect(page.locator(field)).toBeFocused();
      await page.keyboard.type(words);
      if (i < 4) await page.keyboard.press('Escape');
    }
    await expect(items).toHaveCount(5);
    await screenSettled(page, 0);
    expect(await scrolled(page)).toBe(0);
    const area = await page.locator('main.stage').boundingBox();
    const last = await items.last().boundingBox();
    if (!area || !last) throw new Error('nothing to measure');
    expect(last.y).toBeGreaterThanOrEqual(area.y);
    expect(last.y + last.height).toBeLessThanOrEqual(area.y + area.height);
    expect(last.x).toBeGreaterThanOrEqual(area.x);
    await expect(page.locator(field)).toBeFocused();
  });
}

test('a button out of sight that takes the focus is brought in by the camera, which leaves the stage unscrolled', async ({
  page,
}) => {
  await open(page);
  await page.locator('.device-name').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  const pick = page.locator('.device-label').nth(1).getByRole('button', { name: 'Pick this' });
  await expect(pick).toBeInViewport();
  await screenSettled(page, 1);
  const area = await page.locator('main.stage').boundingBox();
  if (!area) throw new Error('no stage');
  // Pan the board until the button is below the stage.
  await page.mouse.move(area.x + 20, area.y + area.height / 2);
  for (let i = 0; i < 8; i++) await page.mouse.wheel(0, -200);
  await expect(pick).not.toBeInViewport();
  const moved = () => page.locator('.world').evaluate((el) => getComputedStyle(el).transform);
  const before = await moved();
  await pick.focus();
  await expect(pick).toBeFocused();
  await expect.poll(() => scrolled(page)).toBe(0);
  await expect.poll(moved).not.toBe(before);
  await expect(pick).toBeInViewport();
});
