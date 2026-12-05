import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, clearComments, middle, open, screen } from './helpers.ts';

clearBoardBeforeEach();

/** A board of one screen showing a page that redraws itself every frame (fixtures/vite-react/frames.html). */
async function openFramesPage(page: Page) {
  const board = { version: 2, frames: [{ id: 'f_frames', path: '/frames.html', device: 'Laptop', x: 0, y: 0 }] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  // It draws itself through a frame, so the page still has to show.
  await expect(screen(page, 0).locator('#title')).toHaveText('Drawn by a frame');
}

const frames = (page: Page) =>
  screen(page, 0)
    .locator('body')
    .evaluate(() => (window as unknown as { frameCount: number }).frameCount);

/** Whether the page drew any frame in a while. */
async function drawing(page: Page): Promise<boolean> {
  const before = await frames(page);
  await page.waitForTimeout(300);
  return (await frames(page)) > before;
}

const leaveTheScreen = async (page: Page) => {
  const toolbar = await middle(page, '.toolbar');
  await page.mouse.move(toolbar.x, toolbar.y);
};

const held = (page: Page) => page.locator('.device-label .device-held');

test('a page that redraws every frame stops while its screen isn’t in use, and says so', async ({ page }) => {
  await openFramesPage(page);
  await leaveTheScreen(page);
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
  await expect(held(page)).toBeVisible();
  await expect(held(page)).toHaveAttribute('title', /Point at the screen to let it move/);

  // Pointing at the screen lets it draw again, at once.
  await screen(page, 0).locator('#count').hover();
  await expect.poll(() => drawing(page)).toBe(true);
  await expect(held(page)).toBeHidden();

  await leaveTheScreen(page);
  await expect.poll(() => drawing(page)).toBe(false);
  await expect(held(page)).toBeVisible();
});

test('while a loop is held, the page’s other frames still run', async ({ page }) => {
  await openFramesPage(page);
  await leaveTheScreen(page);
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
  const frame = screen(page, 0);

  // A two-frame class toggle from a timer completes.
  await frame.locator('body').evaluate(() => (window as unknown as { toggleLater: () => void }).toggleLater());
  await expect(frame.locator('#toggled')).toHaveClass('enter-to');
  // `await` on a frame in the app's logic goes on.
  await frame.locator('body').evaluate(() => (window as unknown as { loadLater: () => void }).loadLater());
  await expect(frame.locator('#status')).toHaveText('loaded');
  // And the endless loop is still held.
  expect(await drawing(page)).toBe(false);
});

test('a screen with focus in it keeps drawing after the pointer leaves', async ({ page }) => {
  await openFramesPage(page);
  await page.getByRole('radio', { name: 'Interact' }).click();
  await screen(page, 0).locator('#field').click();
  await leaveTheScreen(page);
  await page.waitForTimeout(3000);
  expect(await drawing(page)).toBe(true);
  await expect(held(page)).toBeHidden();
});

test('Motion in every screen lets it draw, and is remembered after a reload', async ({ page }) => {
  await openFramesPage(page);
  await leaveTheScreen(page);
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);

  await page.getByRole('button', { name: 'Show or hide' }).click();
  const everywhere = page.getByRole('menuitemcheckbox', { name: 'Motion in every screen' });
  await everywhere.click();
  await expect.poll(() => drawing(page)).toBe(true);
  await expect(held(page)).toBeHidden();

  await page.reload();
  await expect(screen(page, 0).locator('#title')).toHaveText('Drawn by a frame');
  await leaveTheScreen(page);
  await page.waitForTimeout(3000);
  expect(await drawing(page)).toBe(true);
  await page.getByRole('button', { name: 'Show or hide' }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Motion in every screen' })).toHaveAttribute(
    'aria-checked',
    'true',
  );
});

test('a pin follows its element when the page changes after standing still', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  const button = screen(page, 0).locator('.button');
  await button.click();
  const box = page.getByRole('textbox', { name: 'Comment' });
  await box.fill('Follow me');
  await box.press('ControlOrMeta+Enter');
  const pin = page.locator('.comment-pin[data-thread]');
  await expect(pin).toHaveCount(1);
  /** Where the pin is from its element, in the board's window. */
  const offset = async () => {
    const [p, b] = [await pin.boundingBox(), await button.boundingBox()];
    if (!p || !b) throw new Error('not on screen');
    return { x: Math.round(p.x - b.x), y: Math.round(p.y - b.y), buttonX: b.x };
  };
  const before = await offset();

  // Long after anything moved, the page moves the element with a transition: the pin goes with it, and ends where it does.
  await page.waitForTimeout(1500);
  await button.evaluate((el) => {
    (el as HTMLElement).style.transition = 'margin-left 300ms';
    (el as HTMLElement).style.marginLeft = '120px';
  });
  await expect.poll(async () => (await offset()).buttonX).toBeGreaterThan(before.buttonX + 10);
  await page.waitForTimeout(500);
  const after = await offset();
  expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y });
  await clearComments(page);
});
