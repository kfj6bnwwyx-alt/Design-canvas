import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, screen } from './helpers.ts';

clearBoardBeforeEach();

// A screen is as tall as its page, so a short page on a laptop's screen is a short window; a modal sized in window
// units is the device's size, and centred in the short window it is cut off at the top and the bottom. So a screen
// shows the device's height while a dialog is open over its page (src/inspector/pageLayer.ts, src/shell/fit.ts).

const LAPTOP_HEIGHT = 800;

test('a dialog on a screen shorter than its device is whole while it is open, and the screen returns after', async ({
  page,
}) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_modal', path: '/modal.html', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  const modal = screen(page, 0).locator('#modal');
  const height = () => page.locator('.device').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect(screen(page, 0).locator('#open')).toBeVisible();
  await expect.poll(height).toBeLessThan(LAPTOP_HEIGHT / 2);
  const short = await height();

  await page.getByRole('radio', { name: 'Interact' }).click();
  await screen(page, 0).locator('#open').click();

  // The screen grows to the device's height, and the modal is inside it, heading and button both.
  await expect.poll(height).toBe(LAPTOP_HEIGHT);
  const inside = () =>
    modal.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom, window: innerHeight };
    });
  await expect.poll(async () => (await inside()).window).toBe(LAPTOP_HEIGHT);
  const box = await inside();
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.bottom).toBeLessThanOrEqual(box.window);
  await expect(screen(page, 0).locator('h2')).toBeInViewport();

  // It stays that height, rather than growing and shrinking by turns.
  await expect.poll(height).toBe(LAPTOP_HEIGHT);

  await screen(page, 0).locator('#close').click();
  await expect.poll(height).toBe(short);
});

/** The tallest the first screen has been from now on, as the board draws it. */
const watchHeights = (page: Page) =>
  page.evaluate(() => {
    const device = document.querySelector('.device') as HTMLElement;
    const seen = { tallest: Number.parseFloat(device.style.height) };
    new MutationObserver(() => {
      seen.tallest = Math.max(seen.tallest, Number.parseFloat(device.style.height));
    }).observe(device, { attributes: true, attributeFilter: ['style'] });
    (window as unknown as { seenHeights: typeof seen }).seenHeights = seen;
  });
const tallest = (page: Page) =>
  page.evaluate(() => (window as unknown as { seenHeights: { tallest: number } }).seenHeights.tallest);

test('what only looks like a dialog leaves the screen as short as its page', async ({ page }) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_layers', path: '/layers.html', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#tipper')).toBeVisible();
  const height = () => page.locator('.device').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect.poll(height).toBeLessThan(LAPTOP_HEIGHT / 2);
  await watchHeights(page);

  // A closed drawer and a background behind the page are there from the start; a tooltip and a loading overlay come and go.
  await page.getByRole('radio', { name: 'Interact' }).click();
  await screen(page, 0).locator('#tipper').click();
  await expect(screen(page, 0).locator('#tip')).toBeVisible();
  await screen(page, 0).locator('#load').click();
  await expect(screen(page, 0).locator('#loading')).toBeVisible();
  await expect(screen(page, 0).locator('#loading')).toBeHidden();
  // Long enough for the screen to have grown, had any of it counted: it takes a layer a second or so to.
  await page.waitForTimeout(2000);
  expect(await tallest(page)).toBeLessThan(LAPTOP_HEIGHT / 2);
});

test('a dialog open over a screen placed below is drawn over it, so its Close can be pressed', async ({ page }) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [
        { id: 'f_modal', path: '/modal.html', device: 'Laptop', x: 0, y: 0 },
        { id: 'f_below', path: '/modal.html', device: 'Laptop', x: 0, y: 520 },
      ],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#open')).toBeVisible();
  await expect(screen(page, 1).locator('#open')).toBeVisible();
  const height = (n: number) =>
    page
      .locator('.device')
      .nth(n)
      .evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect.poll(() => height(0)).toBeLessThan(LAPTOP_HEIGHT / 2);
  const short = await height(0);
  await page.getByRole('radio', { name: 'Interact' }).click();
  await screen(page, 0).locator('#open').click();
  await expect.poll(() => height(0)).toBe(LAPTOP_HEIGHT);
  await expect(page.locator('.device').nth(0)).toHaveClass(/is-layered/);
  await expect(page.locator('.device').nth(1)).not.toHaveClass(/is-layered/);

  // The dialog's Close is below where the screen under it starts, and still takes the pointer.
  const close = screen(page, 0).locator('#close');
  // The modal scrolls inside the page; its Close is at the end.
  await close.scrollIntoViewIfNeeded();
  await expect(close).toBeVisible();
  const inside = await close.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  // The page is drawn scaled with the board, which a box read inside it doesn't know.
  const frame = await page
    .locator('.device')
    .nth(0)
    .locator('iframe')
    .evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, scale: r.width / (el as HTMLIFrameElement).offsetWidth };
    });
  const x = frame.x + inside.x * frame.scale;
  const y = frame.y + inside.y * frame.scale;
  const top = await page.evaluate(
    ([px, py]) => document.elementFromPoint(px, py)?.closest('.device')?.getAttribute('data-canvas-item'),
    [x, y],
  );
  expect(top).toBe('frame:f_modal');
  await page.mouse.move(x - 40, y - 20);
  await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.down();
  await page.mouse.up();

  // The screen goes back to its page's height, and the one below takes the pointer again.
  await expect.poll(() => height(0)).toBe(short);
  await expect(page.locator('.device').nth(0)).not.toHaveClass(/is-layered/);
  const open = await screen(page, 1).locator('#open').boundingBox();
  if (!open) throw new Error('no Open below');
  await page.mouse.move(open.x + 4, open.y + 4);
  await page.mouse.move(open.x + open.width / 2, open.y + open.height / 2, { steps: 5 });
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => height(1)).toBe(LAPTOP_HEIGHT);
});

/** A one-screen board on `path`, in Interact, and what the screen's height is. */
async function openShort(page: Page, path: string) {
  await page.request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames: [{ id: 'f_one', path, device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  const height = () => page.locator('.device').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect(screen(page, 0).locator('#open')).toBeVisible();
  await expect.poll(height).toBeLessThan(LAPTOP_HEIGHT / 2);
  await page.getByRole('radio', { name: 'Interact' }).click();
  return height;
}

test("a modal in a component's open shadow root grows its screen, and it returns when it closes", async ({ page }) => {
  const height = await openShort(page, '/shadow-modal.html');
  const short = await height();
  await screen(page, 0).locator('#open').click();
  await expect.poll(height).toBe(LAPTOP_HEIGHT);
  await screen(page, 0).locator('#close').click();
  await expect.poll(height).toBe(short);
});

test("a full-window popover opened by the page's own button grows its screen, and it returns when it closes", async ({
  page,
}) => {
  const loaded = Date.now();
  const height = await openShort(page, '/popover.html');
  const short = await height();
  // The page's own late looks (at 1 s and 3 s) would find a popover opened before them; wait them out, so only the popover's `toggle` can.
  await expect.poll(() => Date.now() - loaded, { intervals: [100] }).toBeGreaterThan(3300);
  await screen(page, 0).locator('#open').click();
  await expect(screen(page, 0).locator('#sheet')).toBeVisible();
  await expect.poll(height, { timeout: 2500 }).toBe(LAPTOP_HEIGHT);
  await screen(page, 0).locator('#close').click();
  await expect.poll(height, { timeout: 2500 }).toBe(short);
});

test('a screen is grown for a dialog soon after it opens, not several seconds', async ({ page }) => {
  const height = await openShort(page, '/modal.html');
  await screen(page, 0).locator('#open').click();
  const opened = Date.now();
  await expect.poll(height, { timeout: 3000, intervals: [50] }).toBe(LAPTOP_HEIGHT);
  // About 0.4 s, and a screen whose timers Chrome slows to one a second no more than about 1.4 s; allowed 2 s.
  expect(Date.now() - opened).toBeLessThan(2000);
});
