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
