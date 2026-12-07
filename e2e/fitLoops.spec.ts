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
  expect(JSON.stringify(fits)).not.toMatch(/height\\*":null/);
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

test("a window-sized page with a status line that keeps changing height keeps its screen at the device's height", async ({
  page,
}) => {
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_clock', path: '/winclock.html', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#f')).toBeVisible();
  // The page follows its window: the screen is tried at its page's height, then settles at the device's 800 px.
  const loaded = Date.now();
  await expect.poll(() => Date.now() - loaded, { intervals: [200], timeout: 10_000 }).toBeGreaterThan(4000);
  // The status line goes on changing: every height the screen takes is recorded, from now on.
  await page.evaluate(() => {
    const device = document.querySelector('.device') as HTMLElement;
    const seen: number[] = [Number.parseFloat(device.style.height)];
    (window as unknown as { __seen: number[] }).__seen = seen;
    new MutationObserver(() => seen.push(Number.parseFloat(device.style.height))).observe(device, {
      attributes: true,
      attributeFilter: ['style'],
    });
  });
  const from = Date.now();
  await expect.poll(() => Date.now() - from, { intervals: [200], timeout: 10_000 }).toBeGreaterThan(6000);
  const seen = await page.evaluate(() => (window as unknown as { __seen: number[] }).__seen);
  expect(new Set(seen)).toEqual(new Set([800]));
});

/** Every height the first screen is drawn at, from the page load, sampled every 50 ms. */
const recordHeights = (page: Page) =>
  page.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { __seen: number[] }).__seen = seen;
    setInterval(() => {
      const device = document.querySelector('.device') as HTMLElement | null;
      if (device) seen.push(Number.parseFloat(device.style.height));
    }, 50);
  });

const heightsSeen = (page: Page) => page.evaluate(() => (window as unknown as { __seen: number[] }).__seen);

const oneScreen = (page: Page, path: string, device = 'Laptop') =>
  page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_one', path, device, x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });

const waitFor = (ms: number) => {
  const from = Date.now();
  return expect.poll(() => Date.now() - from, { intervals: [100], timeout: ms + 5000 }).toBeGreaterThan(ms);
};

/** The heights in the order they were drawn, a height held for several samples counted once. */
const steps = (seen: number[]) => seen.filter((h, i) => i === 0 || h !== seen[i - 1]);

test('an ordinary page that grows once is followed up, and its screen never goes below its page on the way', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await recordHeights(page);
  await oneScreen(page, '/ordacc.html');
  await page.goto('/__canvas/');
  // A page of 1500 px and its header; at 3 s a panel of 400 px opens, at 8 s it closes.
  await expect.poll(async () => (await heightsSeen(page)).at(-1), { timeout: 20_000 }).toBeGreaterThanOrEqual(1500);
  const first = (await heightsSeen(page)).findLast((h) => h >= 1500) as number;
  await expect.poll(async () => (await heightsSeen(page)).at(-1), { timeout: 20_000 }).toBeGreaterThan(first + 300);
  await waitFor(7000);
  const seen = await heightsSeen(page);
  const reached = seen.findIndex((h) => h >= 1500);
  // The page is never shorter than its first 1500 px, so the screen never is: not to the device's 800 px, nor to anything under it.
  expect(Math.min(...seen.slice(reached))).toBeGreaterThanOrEqual(first);
  expect(seen.at(-1)).toBe(first);
});

test('a page that grows every 5 s is followed up each time, and its screen never goes down on the way', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await recordHeights(page);
  await oneScreen(page, '/grow5.html');
  await page.goto('/__canvas/');
  // Four blocks of 300 px, at 0.5 s and every 5 s after: the page only ever gets taller.
  await expect.poll(async () => (await heightsSeen(page)).at(-1), { timeout: 30_000 }).toBeGreaterThanOrEqual(1200);
  await waitFor(3000);
  // Before the page is measured the screen is the device's 800 px; from its first measurement on it never goes down.
  const drawnSteps = steps(await heightsSeen(page));
  const seen = drawnSteps.slice(drawnSteps.findIndex((h) => h !== 800));
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
});

test('a window-sized splash that gives way to a long page is followed from then on, after a reload too', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await oneScreen(page, '/splashvh.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.sp, .blk')).not.toHaveCount(0);
  // The list of 2500 px and its image of 300 px, under a header of 64 px.
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 30_000, intervals: [250] }).toBeGreaterThan(2800);
  const settled = await drawn(page).then((h) => h[0]);
  // The same board again, with the verdict and the fits kept from the visit: the splash is held, then the list followed.
  await page.reload();
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 30_000, intervals: [250] }).toBe(settled);
});

test('a window-sized page that sets a height of its own is followed once it does', async ({ page }) => {
  test.setTimeout(60_000);
  await oneScreen(page, '/winlong.html');
  await page.goto('/__canvas/');
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 30_000, intervals: [250] }).toBeGreaterThan(3000);
});

test('a window-sized page that answers its window 1.5 s late is held at the device height, without climbing far', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await recordHeights(page);
  await oneScreen(page, '/windeb.html');
  await page.goto('/__canvas/');
  // Asked and found to size itself to its window: kept as that (a null height), which is its screen at the device's 800 px.
  await expect
    .poll(async () => JSON.stringify(await savedFits(page)), { timeout: 60_000, intervals: [250] })
    .toMatch(/height\\*":null/);
  await waitFor(2000);
  const seen = await heightsSeen(page);
  // Its content is its window plus 300 px, so each move of the screen is followed by one of 300 px: two of them are
  // as far as it may climb before it is asked, and never to the 4000 px a screen can be.
  expect(Math.max(...seen)).toBeLessThanOrEqual(800 + 2 * 300);
  expect(seen.at(-1)).toBe(800);
});

test('a page someone is working in is not asked about its window, so a menu open in it stays open', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await oneScreen(page, '/tiedmenu.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#f')).toBeVisible();
  // Asked once and found to size itself to its window.
  await expect
    .poll(async () => JSON.stringify(await savedFits(page)), { timeout: 30_000, intervals: [250] })
    .toMatch(/height\\*":null/);
  await page.keyboard.press('i');
  await screen(page, 0).locator('#mb').click();
  await expect(screen(page, 0).locator('#menu')).toBeVisible();
  // The menu pushes the page's content down at a window that hasn't changed, which is a reason to ask it, and the page
  // closes the menu when asked. Nobody asks it while the screen is in use.
  await waitFor(6000);
  await expect(screen(page, 0).locator('#menu')).toBeVisible();
});

test('a page that grows in equal steps every 4 s is followed within a second of each step after the first two', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await oneScreen(page, '/growsteps.html');
  await page.goto('/__canvas/');
  const content = () =>
    screen(page, 0)
      .locator('html')
      .evaluate((el) => el.scrollHeight);
  // The first two steps are held for, once, to see whether the page follows its window; the rest are followed as they come.
  for (const n of [4, 5, 6]) {
    await expect(screen(page, 0).locator('.blk')).toHaveCount(n, { timeout: 20_000 });
    await expect
      .poll(async () => (await content()) - (await drawn(page))[0], { timeout: 1500, intervals: [100] })
      .toBeLessThanOrEqual(1);
  }
});

test('a window-sized page that answers late is never asked about its window while its screen is in use', async ({
  page,
}) => {
  test.setTimeout(90_000);
  // How often the page's window was seen made taller than its screen (src/shell/nudges.ts), and when in use began.
  await page.addInitScript(() => {
    const w = window as unknown as { __nudged: number; __inUse: number | null };
    w.__nudged = 0;
    w.__inUse = null;
    setInterval(() => {
      const frame = document.querySelector('.device iframe:not(.device-snapshot iframe)');
      if (w.__inUse !== null && /calc\(100% \+/.test(frame?.getAttribute('style') ?? '')) w.__nudged++;
    }, 25);
  });
  await oneScreen(page, '/debmenu.html', 'Mobile');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#f')).toBeVisible();
  await page.keyboard.press('i');
  await screen(page, 0).locator('#mb').click();
  await page.evaluate(() => {
    (window as unknown as { __inUse: number }).__inUse = Date.now();
  });
  // Its screen climbs while it is used, by its own moves, a step a second and a half; nothing may ask it meanwhile.
  await waitFor(9000);
  expect(await page.evaluate(() => (window as unknown as { __nudged: number }).__nudged)).toBe(0);
});

test('a page kept as window-sized that no longer is, is freed after it loads, with no one pressing anything', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await oneScreen(page, '/flip.html');
  await page.goto('/__canvas/');
  await expect
    .poll(async () => JSON.stringify(await savedFits(page)), { timeout: 30_000, intervals: [250] })
    .toMatch(/height\\*":null/);
  await page.reload();
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 20_000, intervals: [250] }).toBeGreaterThan(2400);
});
