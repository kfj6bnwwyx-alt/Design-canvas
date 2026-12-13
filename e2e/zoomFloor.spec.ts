import { expect, test } from '@playwright/test';
import { clearBoardBeforeEach } from './helpers.ts';

clearBoardBeforeEach();

const SCREENS = 50;
const STEP = 1280 + 80;

test('the longest row a board holds, 50 laptops side by side, fits the window, with its names kept inside their screens', async ({
  page,
  request,
}) => {
  const frames = Array.from({ length: SCREENS }, (_, i) => ({
    id: `row-${i}`,
    path: '/',
    device: 'Laptop',
    name: `A screen with a rather long name, number ${i}`,
    x: i * STEP,
    y: 0,
  }));
  const saved = await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames, notes: [], connectors: [] },
  });
  expect(saved.ok()).toBe(true);
  await page.goto('/__canvas/');
  await expect(page.locator('.device')).toHaveCount(SCREENS);

  await page.keyboard.press('Shift+1');
  const viewport = page.viewportSize() ?? { width: 0, height: 0 };
  await expect(async () => {
    const first = await page.locator('.device').first().boundingBox();
    const last = await page.locator('.device').last().boundingBox();
    if (!first || !last) throw new Error('not on screen');
    expect(first.x).toBeGreaterThanOrEqual(0);
    expect(last.x + last.width).toBeLessThanOrEqual(viewport.width);
  }).toPass({ timeout: 10_000 });

  // Below the old floor of 10%, and still drawn: each screen is a sliver, and its name is cut at its edge.
  const scale = await page
    .locator('.world')
    .evaluate((el) => Number.parseFloat(/scale\(([^)]+)\)/.exec((el as HTMLElement).style.transform)?.[1] ?? '1'));
  expect(scale).toBeLessThan(0.1);
  expect(scale).toBeGreaterThanOrEqual(0.01);
  const screens = await page.locator('.device').evaluateAll((els) =>
    els.map((el) => {
      const label = el.querySelector('.device-label')?.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return {
        width: box.width,
        label: label?.width ?? 0,
        clipped: label ? getComputedStyle(el.querySelector('.device-label') as Element).overflow : '',
      };
    }),
  );
  for (const s of screens) {
    expect(s.label).toBeLessThanOrEqual(s.width + 0.5);
    expect(s.clipped).toBe('clip');
  }

  // Zooming out stops at 1%.
  const zoom = page.locator('.zoom-menu .menu-select');
  await page.locator('.stage').click({ position: { x: 4, y: 4 } });
  for (let i = 0; i < 3; i++) await page.keyboard.press('ControlOrMeta+-');
  await expect(zoom).toHaveText('1%');
});
