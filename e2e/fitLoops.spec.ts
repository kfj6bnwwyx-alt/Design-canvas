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
  // Its content is its window plus 300 px, so each move of the screen is followed by one of 300 px: three of them are
  // as far as it may climb before it is asked, and never to the 4000 px a screen can be.
  expect(Math.max(...seen)).toBeLessThanOrEqual(800 + 3 * 300);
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

test('a page that grows in equal steps every 4 s is followed within a second of each step, the first ones too', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await oneScreen(page, '/growsteps.html');
  await page.goto('/__canvas/');
  // The page's own height: its scroll height is a question's 128 px more while its window is made taller.
  const content = () =>
    screen(page, 0)
      .locator('main')
      .evaluate((el) => (el as HTMLElement).offsetHeight);
  // Nothing is held for a question: each step, the second and third included, shows at its next reading.
  for (const n of [2, 3, 4, 5, 6]) {
    await expect(screen(page, 0).locator('.blk')).toHaveCount(n, { timeout: 20_000 });
    await expect
      .poll(async () => (await content()) - (await drawn(page))[0], { timeout: 1000, intervals: [100] })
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

/** Every height the first screen is drawn at, with the time (ms, by the clock of the page that holds the board). */
const recordTimed = (page: Page) =>
  page.addInitScript(() => {
    const seen: [number, number][] = [];
    (window as unknown as { __timed: [number, number][] }).__timed = seen;
    setInterval(() => {
      const device = document.querySelector('.device') as HTMLElement | null;
      if (device) seen.push([Date.now(), Number.parseFloat(device.style.height)]);
    }, 50);
  });

const timedHeights = (page: Page) =>
  page.evaluate(() => (window as unknown as { __timed: [number, number][] }).__timed);

/** When the screen first showed `height`, ms by the clock of the board's page; undefined if it never did. */
const shownAt = (seen: [number, number][], height: number, after = 0) =>
  seen.find(([at, h]) => at >= after && h >= height)?.[0];

/**
 * Wait until the recorder has seen the screen at `height` or more, and say when. The board reads as drawn a moment
 * before the recorder's next look at it, so reading the record at once can find the height not yet in it.
 */
const waitShown = async (page: Page, height: number) => {
  await expect
    .poll(async () => shownAt(await timedHeights(page), height), { timeout: 10_000, intervals: [50] })
    .toBeDefined();
  return shownAt(await timedHeights(page), height);
};

test('a list that arrives while the page is being asked about its window is drawn within a second, not after the question', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await recordTimed(page);
  await oneScreen(page, '/loadjump.html');
  await page.goto('/__canvas/');
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 30_000, intervals: [100] }).toBeGreaterThan(3000);
  const arrived = await screen(page, 0)
    .locator('html')
    .evaluate((el) => (el.ownerDocument.defaultView as unknown as { __arrived: number }).__arrived);
  const at = await waitShown(page, 3000);
  // It came two seconds after the load, in the middle of the first question. It is the next reading that shows it.
  expect((at ?? Number.POSITIVE_INFINITY) - arrived).toBeLessThanOrEqual(1000);
});

test('a block of about the size a taller window would add, arriving as the load question is on, is drawn at the next reading', async ({
  page,
}) => {
  test.setTimeout(60_000);
  await recordTimed(page);
  await oneScreen(page, '/lateblock.html');
  await page.goto('/__canvas/');
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 30_000, intervals: [100] }).toBeGreaterThan(1300);
  const arrived = await screen(page, 0)
    .locator('html')
    .evaluate((el) => (el.ownerDocument.defaultView as unknown as { __arrived: number }).__arrived);
  const at = await waitShown(page, 1300);
  // It lands while the question is on: the page's window is 128 px taller than its screen.
  const window = await screen(page, 0)
    .locator('html')
    .evaluate((el) => (el.ownerDocument.defaultView as unknown as { __windowAtArrival: number }).__windowAtArrival);
  const screenThen = (await timedHeights(page)).filter(([when]) => when <= arrived).at(-1)?.[1];
  expect(window - (screenThen ?? 0)).toBe(128);
  // Taken for the page's answer to the taller window, it waits for the window going back for about half a second.
  expect((at ?? Number.POSITIVE_INFINITY) - arrived).toBeLessThanOrEqual(1000);
});

test('a page asked at load that routes, while it is used, to a view sized to its window is back at the device height once let go', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await recordTimed(page);
  await oneScreen(page, '/spawin.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#go')).toBeVisible();
  // Asked once at load, after it has been quiet for a moment, and found not tied.
  await waitFor(4500);
  await page.keyboard.press('i');
  const box = await screen(page, 0).locator('#go').boundingBox();
  if (!box) throw new Error('the link has no box');
  await page.mouse.move(box.x + 20, box.y - 30, { steps: 6 });
  await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 6 });
  await page.mouse.down();
  await page.mouse.up();
  // It is used for a good while: the view climbs, a step of its own for each of the screen's.
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 30_000, intervals: [100] }).toBeGreaterThan(2500);
  await waitFor(3000);
  // Let go, it is asked, found to follow its window, and goes back to the device's height.
  await page.mouse.move(2, 2);
  await page.keyboard.press('Escape');
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 40_000, intervals: [250] }).toBe(800);
});

test('a view with a spinner, used and let go, is asked though its screen is held still, and goes back to the device height', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // What the screen showed whenever its window was made taller: whether its name bar said Loops paused.
  await page.addInitScript(() => {
    const asked: boolean[] = [];
    (window as unknown as { __askedPaused: boolean[] }).__askedPaused = asked;
    let was = false;
    setInterval(() => {
      const frame = document.querySelector('.device iframe');
      const now = /calc\(100% \+/.test(frame?.getAttribute('style') ?? '');
      if (now && !was) asked.push(!!document.querySelector('.device-held'));
      was = now;
    }, 20);
  });
  await oneScreen(page, '/spawinspin.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#go')).toBeVisible();
  await waitFor(4500);
  await page.keyboard.press('i');
  const box = await screen(page, 0).locator('#go').boundingBox();
  if (!box) throw new Error('the link has no box');
  await page.mouse.move(box.x + 20, box.y - 30, { steps: 6 });
  await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 6 });
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 30_000, intervals: [100] }).toBeGreaterThan(2500);
  await waitFor(3000);
  await page.mouse.move(box.x - 150, box.y + 300, { steps: 12 });
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 40_000, intervals: [250] }).toBe(800);
  // The question that sent it back was put with the screen's page held still: Loops paused was showing when it was asked.
  const asked = await page.evaluate(() => (window as unknown as { __askedPaused: boolean[] }).__askedPaused);
  expect(asked.at(-1)).toBe(true);
});

test('an item that arrives a second after a screen is let go is drawn within a second and a half, not nine', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await recordTimed(page);
  await oneScreen(page, '/feedlet.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#in')).toBeVisible();
  // Asked once at load and found not tied; then used from before the first item, which come every 3 s from 5 s.
  await waitFor(3500);
  await page.keyboard.press('i');
  const box = await screen(page, 0).locator('#in').boundingBox();
  if (!box) throw new Error('the field has no box');
  await page.mouse.move(box.x + 20, box.y - 30, { steps: 6 });
  await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 6 });
  await page.mouse.down();
  await page.mouse.up();
  await expect(screen(page, 0).locator('#in')).toBeFocused();
  const clock = () =>
    screen(page, 0)
      .locator('html')
      .evaluate((el) => el.ownerDocument.defaultView?.performance.now() ?? 0);
  // Let go after a long use, about a second before the last item, which comes at 23 s.
  await expect.poll(clock, { timeout: 40_000, intervals: [100] }).toBeGreaterThan(22_000);
  await page.mouse.move(box.x - 150, box.y + 300, { steps: 12 });
  await page.mouse.down();
  await page.mouse.up();
  await expect.poll(() => screen(page, 0).locator('.blk').count(), { timeout: 10_000 }).toBe(8);
  const arrived = await screen(page, 0)
    .locator('html')
    .evaluate((el) => (el.ownerDocument.defaultView as unknown as { __arrived: [number, number][] }).__arrived);
  const when = arrived[arrived.length - 1]?.[0] ?? 0;
  await waitFor(4000);
  const before = (await timedHeights(page)).filter(([t]) => t < when).at(-1)?.[1] ?? 0;
  // The item is 120 px, and nothing else comes in the next four seconds. A busy board's recorder can be behind what's
  // drawn, so its sight of the taller screen is waited for; how late that was is still what's judged.
  await waitShown(page, before + 100);
  const at = shownAt(await timedHeights(page), before + 100, when);
  // How late depends on when the screen is let go: the window is kept taller for 1.5 times the feed's rhythm, so from
  // 0.6 s to 3.4 s over let-go moments (docs/gaps.md). This moment, about a second before an item, measures about 1.5 s or
  // less; the point is that it is drawn then and not nine seconds late.
  expect((at ?? Number.POSITIVE_INFINITY) - when).toBeLessThanOrEqual(1500);
});

test('a window-sized page that gives its window back later than it answered it is held at the device height, not climbed', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await recordTimed(page);
  await oneScreen(page, '/slowback.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#f')).toBeVisible();
  await waitFor(45_000);
  const seen = await timedHeights(page);
  expect(seen.at(-1)?.[1]).toBe(800);
  // It may climb a step or two while it is being found out, and never to the cap.
  expect(Math.max(...seen.map(([, h]) => h))).toBeLessThan(3000);
});

test('rows added with Enter in a page that was asked at load are each drawn within a second while the screen is in use', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await oneScreen(page, '/todo.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#in')).toBeVisible();
  // Asked once, after it has been quiet for a moment, and found not tied.
  await waitFor(4500);
  await page.keyboard.press('i');
  // A person's click into the field, the pointer left resting on it.
  const box = await screen(page, 0).locator('#in').boundingBox();
  if (!box) throw new Error('the field has no box');
  await page.mouse.move(box.x + 20, box.y - 30, { steps: 6 });
  await page.mouse.move(box.x + 20, box.y + box.height / 2, { steps: 6 });
  await page.mouse.down();
  await page.mouse.up();
  await expect(screen(page, 0).locator('#in')).toBeFocused();
  const content = () =>
    screen(page, 0)
      .locator('main')
      .evaluate((el) => (el as HTMLElement).offsetHeight);
  for (let row = 1; row <= 8; row++) {
    await waitFor(2300);
    await page.keyboard.press('Enter');
    await expect(screen(page, 0).locator('li')).toHaveCount(row);
    await expect
      .poll(async () => (await content()) - (await drawn(page))[0], { timeout: 1000, intervals: [100] })
      .toBeLessThanOrEqual(1);
  }
});

test('sections a person opens one by one in a screen each show at once, and the page is never asked meanwhile', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __nudged: number };
    w.__nudged = 0;
    setInterval(() => {
      const frame = document.querySelector('.device iframe:not(.device-snapshot iframe)');
      if (/calc\(100% \+/.test(frame?.getAttribute('style') ?? '')) w.__nudged++;
    }, 25);
  });
  await oneScreen(page, '/sections.html', 'Mobile');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#add')).toBeVisible();
  await page.keyboard.press('i');
  const content = () =>
    screen(page, 0)
      .locator('html')
      .evaluate((el) => el.scrollHeight);
  // Five sections of 426 px, 3.3 s apart, the pointer on the screen all the time.
  for (let n = 1; n <= 5; n++) {
    await screen(page, 0).locator('#add').click();
    await expect(screen(page, 0).locator('.blk')).toHaveCount(n);
    await expect
      .poll(async () => (await content()) - (await drawn(page))[0], { timeout: 1000, intervals: [100] })
      .toBeLessThanOrEqual(1);
    await waitFor(3300);
  }
  expect(await page.evaluate(() => (window as unknown as { __nudged: number }).__nudged)).toBe(0);
});

test('a window-sized page used from the start never takes its screen far above the device, and goes back when let go', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await recordTimed(page);
  await oneScreen(page, '/tiedmenu.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#mb')).toBeVisible();
  // Its staircase is being asked about when someone starts using it.
  await waitFor(500);
  await page.keyboard.press('i');
  // The pointer is on it for a few seconds before the menu is opened.
  await screen(page, 0).locator('#mb').hover();
  await waitFor(3000);
  await screen(page, 0).locator('#mb').click();
  await waitFor(6000);
  const inUse = await timedHeights(page);
  // Its content is its window plus 360 px: three steps of its screen is as far as it climbs while it is used.
  expect(Math.max(...inUse.map(([, h]) => h))).toBeLessThanOrEqual(800 + 3 * 360);
  // Let go, it is asked within a second or so, and found to follow its window.
  await page.mouse.move(2, 2);
  await page.keyboard.press('Escape');
  await expect.poll(() => drawn(page).then((h) => h[0]), { timeout: 6000, intervals: [100] }).toBe(800);
});

test('a feed whose lines come 3, 3 and 6 s apart is followed to each line at its next reading, again and again', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await recordTimed(page);
  await oneScreen(page, '/feedpat.html');
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.blk').first()).toBeVisible();
  const marks = () =>
    screen(page, 0)
      .locator('html')
      .evaluate((el) => (el.ownerDocument.defaultView as unknown as { __marks?: [number, number][] }).__marks ?? []);
  await expect
    .poll(async () => (await marks()).length, { timeout: 60_000, intervals: [500] })
    .toBeGreaterThanOrEqual(8);
  // The lines so far; the newest has only just arrived, so its screen is waited for before anyone is held to a second.
  const arrived = await marks();
  const [, last] = arrived[arrived.length - 1];
  await expect
    .poll(async () => shownAt(await timedHeights(page), last - 1), { timeout: 10_000, intervals: [100] })
    .toBeDefined();
  const seen = await timedHeights(page);
  // Each line is on the screen within a second of arriving, whatever it was asked meanwhile.
  for (const [at, height] of arrived) {
    const shown = shownAt(seen, height - 1, at - 100);
    expect((shown ?? Number.POSITIVE_INFINITY) - at, `line at ${at}`).toBeLessThanOrEqual(1000);
  }
});

test('a page found window-sized after its screen changed device is drawn at the new device’s height', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await oneScreen(page, '/windeb.html', 'Mobile');
  await page.goto('/__canvas/');
  const drawn = () =>
    page
      .locator('.device')
      .first()
      .evaluate((el) => Math.round(parseFloat(getComputedStyle(el).height)));
  // Still followed, taller than its device, when the device is changed.
  await expect.poll(drawn, { intervals: [50] }).toBeGreaterThan(844);
  await page.locator('.device-label').first().click();
  await page.getByRole('combobox', { name: 'Screen size' }).selectOption('Desktop');
  // Found to size itself to its window: the screen is Desktop's 900 px, not the height it had on the way.
  await expect
    .poll(async () => JSON.stringify(await savedFits(page)), { timeout: 60_000, intervals: [250] })
    .toMatch(/height\\*":null/);
  await expect.poll(drawn, { timeout: 10_000 }).toBe(900);
});
