import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, screen } from './helpers.ts';

clearBoardBeforeEach();

// A screen with no height of its own follows its page. A page that grows or shrinks by itself must not be taken for one
// that sizes itself to the window (src/shell/fit.ts), however many screens the board has, and one whose layout never
// rests is still measured (src/inspector/contentHeight.ts).

const drawn = (page: Page) =>
  page.locator('.device').evaluateAll((els) => els.map((el) => Number.parseFloat((el as HTMLElement).style.height)));

const savedFits = (page: Page) =>
  page.evaluate(() => Object.entries(localStorage).filter(([key]) => key.startsWith('canvas:fits')));

test('20 screens of pages that grow and shrink by themselves each follow their page, and none is taken for window-sized', async ({
  page,
}) => {
  test.setTimeout(90_000);
  const frames = Array.from({ length: 20 }, (_, i) => ({
    id: `f${i}`,
    path: i % 2 ? '/shrinks.html' : '/grows.html',
    device: 'Mobile',
    x: (i % 10) * 500,
    y: Math.floor(i / 10) * 4000,
  }));
  await page.request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await expect(page.locator('.device')).toHaveCount(20);
  // Grows to 7 blocks of 300 px by about 4 s; shrinks from 7 to 1 by about 8 s.
  await expect
    .poll(async () => (await drawn(page)).map((h, i) => (i % 2 ? h < 400 : h > 2000)).every(Boolean), {
      timeout: 40_000,
      intervals: [500],
    })
    .toBe(true);
  // Nothing saved as sized to the window (a null height), which would be kept across reloads.
  const fits = await savedFits(page);
  expect(JSON.stringify(fits)).not.toContain('"height":null');
});

test('a page whose layout changes every 100 ms is still measured, about once a second', async ({ page }) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_rest', path: '/restless.html', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  const height = async () => (await drawn(page))[0];
  await expect(screen(page, 0).locator('#box')).toBeVisible();
  // A screen is the device's height until its page is measured, then 300 px and more: 1 px taller every 100 ms, with no 150 ms of quiet.
  await expect.poll(height, { timeout: 8000, intervals: [250] }).toBeLessThan(500);
  const first = await height();
  await expect.poll(height, { timeout: 8000, intervals: [250] }).toBeGreaterThan(first + 20);
});
