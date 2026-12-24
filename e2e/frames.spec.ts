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
  // It says what is held, and what isn't.
  // Two bars, named for whoever can't see them.
  await expect(held(page)).toHaveAttribute('aria-label', 'Loops paused');
  await expect(held(page).locator('svg')).toBeVisible();
  await expect(held(page)).toHaveAttribute('title', /Content the page changes on a timer still updates/);
  await expect(held(page)).toHaveAttribute('title', /Point at the screen to let it all move/);

  // Pointing at the screen lets it draw again, at once.
  await screen(page, 0).locator('#count').hover();
  await expect.poll(() => drawing(page)).toBe(true);
  await expect(held(page)).toBeHidden();

  await leaveTheScreen(page);
  await expect.poll(() => drawing(page)).toBe(false);
  await expect(held(page)).toBeVisible();
});

test('a loop that asks for each frame from a timer stops too, while a clock and a one-off frame still run', async ({
  page,
}) => {
  test.slow();
  const board = { version: 2, frames: [{ id: 'f_timer', path: '/frames-timer.html', device: 'Laptop', x: 0, y: 0 }] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  const frame = screen(page, 0);
  await expect(frame.locator('#title')).toHaveText('Drawn by a frame');
  await leaveTheScreen(page);
  await expect.poll(() => drawing(page), { timeout: 20_000 }).toBe(false);
  await expect(held(page)).toBeVisible();

  // The timers go on: a clock that draws in a frame, and a frame asked for once.
  const seconds = Number(await frame.locator('#seconds').textContent());
  await expect.poll(async () => Number(await frame.locator('#seconds').textContent())).toBeGreaterThan(seconds + 1);
  await call(page, 'onceLater');
  await expect(frame.locator('#once')).toHaveText('done');
  await expect.poll(() => drawing(page), { timeout: 20_000 }).toBe(false);

  await frame.locator('#count').hover();
  await expect.poll(() => drawing(page)).toBe(true);
  await expect(held(page)).toBeHidden();
  await leaveTheScreen(page);
  await expect.poll(() => drawing(page), { timeout: 20_000 }).toBe(false);
  await expect(held(page)).toBeVisible();
});

for (const [name, query] of [
  ['awaits each frame', ''],
  ['is an async function handing itself to the next frame', '?step'],
] as const) {
  test(`a loop that ${name} stops too, while app logic waiting for a frame goes on`, async ({ page }) => {
    test.slow();
    const board = {
      version: 2,
      frames: [{ id: 'f_promise', path: `/frames-promise.html${query}`, device: 'Laptop', x: 0, y: 0 }],
    };
    await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
    await page.goto('/__canvas/');
    await expect(screen(page, 0).locator('#count')).not.toHaveText('0');
    await leaveTheScreen(page);
    await expect.poll(() => drawing(page), { timeout: 20_000 }).toBe(false);
    await expect(held(page)).toBeVisible();
    // What the loop changes after its frame's promise is its own doing: it stays held.
    const still = await frames(page);
    await page.waitForTimeout(3000);
    expect(await frames(page)).toBe(still);

    const status = screen(page, 0).locator('#status');
    await call(page, 'loadOnce');
    await expect(status).toHaveText('loaded');
    // A finite animation longer than a loop's second, then a frame the app asks for once it's over.
    await call(page, 'animateThenGo');
    await expect(status).toHaveText('went');
    await expect.poll(() => drawing(page), { timeout: 20_000 }).toBe(false);

    await screen(page, 0).locator('#count').hover();
    await expect.poll(() => drawing(page)).toBe(true);
    await expect(held(page)).toBeHidden();
    // Its chain goes on across the hold, so it's held again at once.
    await leaveTheScreen(page);
    await expect.poll(() => drawing(page), { timeout: 2000 }).toBe(false);
    await expect(held(page)).toBeVisible();
  });
}

test('a frame of the page’s own is held with its page, and what starts in it meanwhile still plays', async ({
  page,
}) => {
  test.slow();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const board = { version: 2, frames: [{ id: 'f_inner', path: '/frames-inner.html', device: 'Laptop', x: 0, y: 0 }] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  const inner = screen(page, 0).locator('#own').contentFrame();
  const body = inner.locator('body');
  await expect(inner.locator('#count')).not.toHaveText('0');
  const count = () => body.evaluate(() => (window as unknown as { frameCount: number }).frameCount);
  const moving = async () => {
    const before = await count();
    await page.waitForTimeout(300);
    return (await count()) > before;
  };
  /** The rate of the endless CSS animation in a frame written into the page, inside a component. */
  const spinRate = () =>
    screen(page, 0)
      .locator('#component')
      .evaluate((el) => el.shadowRoot?.querySelector('iframe')?.contentDocument?.getAnimations()[0]?.playbackRate);
  await leaveTheScreen(page);
  await expect.poll(moving, { timeout: 20_000 }).toBe(false);
  await expect.poll(spinRate).toBe(0);
  await expect(held(page)).toBeVisible();

  // A frame it asks for once runs, and an animation longer than a loop's second plays to its end.
  await body.evaluate(() => new Promise(requestAnimationFrame));
  await body.evaluate(() => (window as unknown as { startProgress: () => void }).startProgress());
  await expect
    .poll(() => body.evaluate(() => (window as unknown as { progress: number }).progress), { timeout: 8000 })
    .toBe(1);
  await expect.poll(moving, { timeout: 10_000 }).toBe(false);

  // What is watched in it stays its own: its elements are of its window's classes, those it had and any it is given.
  const written = screen(page, 0).frameLocator('#component iframe').locator('body');
  const strangersIn = (at: typeof body) =>
    at.evaluate(async (el) => {
      el.insertAdjacentHTML('beforeend', '<section><b>new</b></section>');
      await new Promise((r) => setTimeout(r, 50));
      return [...document.querySelectorAll('*')]
        .filter((e) => !(e instanceof Element))
        .map((e) => (e as Element).localName);
    });
  expect([await strangersIn(body), await strangersIn(written)]).toEqual([[], []]);

  await screen(page, 0).locator('#title').hover();
  await expect.poll(moving).toBe(true);
  await expect.poll(spinRate).toBe(1);
  await expect(held(page)).toBeHidden();

  // Loaded again while nobody uses the screen, it arrives, and is held once it has. `reload()` returns before the old
  // document has gone, and what is asked of that one is lost with it, so the new one's load is waited for.
  await leaveTheScreen(page);
  await expect.poll(moving, { timeout: 5000 }).toBe(false);
  await screen(page, 0)
    .locator('#own')
    .evaluate(
      (el: HTMLIFrameElement) =>
        new Promise<void>((loaded) => {
          el.addEventListener('load', () => loaded(), { once: true });
          el.contentWindow?.location.reload();
        }),
    );
  await expect.poll(moving).toBe(true);
  await expect.poll(moving, { timeout: 20_000 }).toBe(false);
  expect([await strangersIn(body), await strangersIn(written)]).toEqual([[], []]);
  expect(errors).toEqual([]);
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
  // The page changed, so the loop ran for a moment too; then it's held again.
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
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

test('a page whose own media code throws is still let go when its screen is used, and held again after', async ({
  page,
}) => {
  const board = { version: 2, frames: [{ id: 'f_odd', path: '/frames-odd.html', device: 'Laptop', x: 0, y: 0 }] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#count')).not.toHaveText('0');
  for (let round = 0; round < 2; round++) {
    await leaveTheScreen(page);
    await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
    await expect(held(page)).toBeVisible();
    // Letting go calls the page's `play`, which returns nothing: the loop still runs and the mark still goes.
    await screen(page, 0).locator('#count').hover();
    await expect.poll(() => drawing(page)).toBe(true);
    await expect(held(page)).toBeHidden();
    expect(
      await screen(page, 0)
        .locator('#quiet')
        .evaluate((v: HTMLVideoElement) => v.paused),
    ).toBe(false);
  }
});

/** A board of one screen showing fixtures/vite-react/frames-late.html, held. */
async function openLatePage(page: Page) {
  const board = { version: 2, frames: [{ id: 'f_late', path: '/frames-late.html', device: 'Laptop', x: 0, y: 0 }] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#count')).not.toHaveText('0');
  await leaveTheScreen(page);
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
  await expect(held(page)).toBeVisible();
}

const call = (page: Page, name: string) =>
  screen(page, 0)
    .locator('body')
    .evaluate((_, fn) => (window as unknown as Record<string, () => void>)[fn](), name);

test('an animation started while a screen is held still finishes, and the loop is held again after', async ({
  page,
}) => {
  await openLatePage(page);
  await call(page, 'startProgress');
  // Two seconds of progress, longer than a chain runs before it counts as a loop, all while nobody points at it.
  await expect
    .poll(
      () =>
        screen(page, 0)
          .locator('body')
          .evaluate(() => (window as unknown as { progress: number }).progress),
      {
        timeout: 6000,
      },
    )
    .toBe(1);
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
  await expect(held(page)).toBeVisible();
});

test('a fade a timer starts on a held loop’s own ticker still plays, changing nothing until the ticker runs', async ({
  page,
}) => {
  await openLatePage(page);
  await call(page, 'fadeLater');
  const title = screen(page, 0).locator('#title');
  await expect.poll(() => title.evaluate((el) => (el as HTMLElement).style.opacity), { timeout: 4000 }).toBe('0.2');
});

test('a page that changes itself every second, as a clock does, is still held nearly all the time', async ({
  page,
}) => {
  test.slow();
  await openLatePage(page);
  // Held and left alone, it draws nothing: the inspector's own timers aren't the page changing.
  const still = await frames(page);
  await page.waitForTimeout(3000);
  expect(await frames(page)).toBe(still);
  await call(page, 'startClock');
  // Its first changes are news, and let the loop run for longer than a second: the mark goes while it visibly runs.
  await expect(held(page)).toBeHidden({ timeout: 3000 });
  // Once the clock has come at its steady period a few times it's routine: the loop is held, and the mark is back.
  await expect(held(page)).toBeVisible({ timeout: 6000 });
  await page.waitForTimeout(1000);
  const before = await frames(page);
  for (let t = 0; t < 5000; t += 250) {
    await expect(held(page)).toBeVisible({ timeout: 100 });
    await page.waitForTimeout(250);
  }
  // Not a frame in five seconds.
  expect(await frames(page)).toBe(before);
});

const callWith = (page: Page, name: string, arg: number) =>
  screen(page, 0)
    .locator('body')
    .evaluate((_, [fn, ms]) => (window as unknown as Record<string, (ms: number) => void>)[fn](ms), [
      name,
      arg,
    ] as const);

test('timers that run all the time, changing nothing, never let a held loop draw', async ({ page }) => {
  test.slow();
  await openLatePage(page);
  await callWith(page, 'startTicks', 16);
  await callWith(page, 'startTicks', 2500);
  const before = await frames(page);
  await page.waitForTimeout(6000);
  expect(await frames(page)).toBe(before);
  expect(
    await screen(page, 0)
      .locator('body')
      .evaluate(() => (window as unknown as { ticks: number }).ticks),
  ).toBeGreaterThan(100);
  await expect(held(page)).toBeVisible();
});

test('polls written the usual ways are routine after their first rounds, and let a held loop draw nothing', async ({
  page,
}) => {
  test.slow();
  await openLatePage(page);
  await callWith(page, 'startPoll', 1000);
  // Its loop never ends, so it isn't waited for.
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      void (window as unknown as { startSleeper: (ms: number) => Promise<void> }).startSleeper(1500);
    });
  // Their first rounds are news; from the third, at a steady period, they're the page's routine.
  await page.waitForTimeout(6000);
  await expect(held(page)).toBeVisible();
  const before = await frames(page);
  await page.waitForTimeout(6000);
  expect(await frames(page)).toBe(before);
  expect(
    await screen(page, 0)
      .locator('body')
      .evaluate(() => (window as unknown as { polls: number }).polls),
  ).toBeGreaterThan(10);
});

/** The opacity of each of `selector` in the screen. */
const opacities = (page: Page, selector: string) =>
  screen(page, 0)
    .locator(selector)
    .evaluateAll((els) => els.map((el) => (el as HTMLElement).style.opacity));

// Each in a page of its own: a page's frames are let run for a while after it changes out of a budget (leeway.ts) that a
// second entrance would meet half spent by the first, and that fills again by the clock, not by what the test waits for.
test('an entrance in steps, each awaiting the same sleep, shows every step: a staggered list', async ({ page }) => {
  test.slow();
  await openLatePage(page);
  await call(page, 'stagger');
  await expect.poll(() => opacities(page, '#list li'), { timeout: 10_000 }).toEqual(Array(12).fill('1'));
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
});

test('an entrance in steps, each awaiting the same sleep, shows every step: a typewriter', async ({ page }) => {
  test.slow();
  await openLatePage(page);
  await call(page, 'typewriter');
  await expect.poll(() => opacities(page, '#typed span'), { timeout: 10_000 }).toEqual(Array(40).fill('1'));
});

/** A board of one screen showing a sequence on a ticker (fixtures/vite-react/frames-sequence.html), held. */
async function openSequencePage(page: Page) {
  const board = { version: 2, frames: [{ id: 'f_seq', path: '/frames-sequence.html', device: 'Laptop', x: 0, y: 0 }] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#title')).toBeVisible();
  await leaveTheScreen(page);
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
  await expect(held(page)).toBeVisible();
}

test('a sequence on a held loop’s ticker, standing still between its steps, still plays every step', async ({
  page,
}) => {
  await openSequencePage(page);
  await call(page, 'sequence');
  await expect.poll(() => opacities(page, '#steps div'), { timeout: 6000 }).toEqual(Array(4).fill('1'));
  await expect.poll(() => drawing(page), { timeout: 10_000 }).toBe(false);
});

test('a toast put in a component’s shadow root from outside any timer still fades in', async ({ page }) => {
  await openLatePage(page);
  await call(page, 'toastInRoot');
  await expect
    .poll(
      () =>
        screen(page, 0)
          .locator('body')
          .evaluate(
            () =>
              (document.getElementById('component')?.shadowRoot?.querySelector('li') as HTMLElement | null)?.style
                .opacity,
          ),
      { timeout: 4000 },
    )
    .toBe('1');
});

test('a fade a timer starts still plays on a page whose clock and timers run all the time', async ({ page }) => {
  test.slow();
  await openLatePage(page);
  await callWith(page, 'startTicks', 16);
  await call(page, 'startClock');
  // The clock's first ticks are news; let them become routine and the loop be held again.
  await page.waitForTimeout(6000);
  await expect.poll(() => drawing(page), { timeout: 4000 }).toBe(false);
  await call(page, 'fadeLater');
  const title = screen(page, 0).locator('#title');
  await expect.poll(() => title.evaluate((el) => (el as HTMLElement).style.opacity), { timeout: 4000 }).toBe('0.2');
  // And it's held again after.
  await expect.poll(() => drawing(page), { timeout: 6000 }).toBe(false);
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
  await button.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
  const place = async () => {
    const { x, y } = await offset();
    return { x, y };
  };
  await expect.poll(place).toEqual({ x: before.x, y: before.y });
  await clearComments(page);
});

/** The opacity each of `selector` shows now, as the browser works it out (a transition's middle included). */
const shown = (page: Page, selector: string) =>
  screen(page, 0)
    .locator(selector)
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).opacity));

/** A board of one screen showing a page still arriving (fixtures/vite-react/arrive.html), with nobody using it. */
async function openArrivingPage(page: Page) {
  const board = { version: 2, frames: [{ id: 'f_arrive', path: '/arrive.html', device: 'Laptop', x: 0, y: 0 }] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('#title')).toBeVisible();
  await leaveTheScreen(page);
}

test('a page still arriving finishes arriving before its loops are held, and what never ends is then held', async ({
  page,
}) => {
  test.slow();
  await openArrivingPage(page);
  const frame = screen(page, 0);
  // A count run from frames for two and a half seconds, staggered reveals a script triggers, and a delayed animation.
  await expect(frame.locator('#count')).toHaveAttribute('data-done', '1', { timeout: 15_000 });
  await expect(frame.locator('#count')).toHaveText('100');
  await expect.poll(() => shown(page, '.reveal'), { timeout: 10_000 }).toEqual(Array(6).fill('1'));
  await expect.poll(() => shown(page, '#slide'), { timeout: 10_000 }).toEqual(['1']);
  // What never ends is held all the same, and says so.
  await expect.poll(() => drawing(page), { timeout: 15_000 }).toBe(false);
  await expect(held(page)).toBeVisible();
});

/** How wide the scroll-driven bar is drawn, as a part of its box: 0 at the top, 1 at the foot. */
const barAt = (page: Page) =>
  screen(page, 0)
    .locator('#bar')
    .evaluate((el) => el.getBoundingClientRect().width / (el.parentElement?.clientWidth ?? 1));

// What was asked of a held loop: it runs as soon as someone uses the screen, as a scroll-driven animation does.
test('a held promise loop and a scroll-driven animation run at once on a wheel, a scroll, a press and a key', async ({
  page,
}) => {
  test.slow();
  const board = {
    version: 2,
    frames: [{ id: 'f_scroll', path: '/frames-promise.html?scroll', device: 'Laptop', x: 0, y: 0 }],
  };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  const frame = screen(page, 0);
  const count = frame.locator('#count');
  await expect(count).not.toHaveText('0');
  await page.getByRole('radio', { name: 'Interact' }).click();
  const heldAgain = async () => {
    await leaveTheScreen(page);
    await expect.poll(() => drawing(page), { timeout: 20_000 }).toBe(false);
    await expect(held(page)).toBeVisible();
  };
  const runsAtOnce = async () => {
    await expect.poll(() => drawing(page), { timeout: 2000 }).toBe(true);
    await expect(held(page)).toBeHidden();
  };

  // A scroll the page makes itself while held: the scroll-driven bar follows, and the loop stays held.
  await heldAgain();
  expect(await barAt(page)).toBeLessThan(0.05);
  await frame.locator('#scroller').evaluate((el) => el.scrollTo(0, 600));
  await expect.poll(() => barAt(page)).toBeGreaterThan(0.1);
  expect(await drawing(page)).toBe(false);

  // A wheel over a page that loaded under a resting pointer, which hears no move to tell it someone is there.
  await count.hover();
  await frame.locator('body').evaluate(() => location.reload());
  await expect(held(page)).toBeVisible({ timeout: 30_000 });
  await page.mouse.wheel(0, 100);
  await runsAtOnce();

  // A press in it, which chooses it: a wheel then scrolls the box, and the bar goes with it.
  await heldAgain();
  await frame.locator('#status').click();
  await runsAtOnce();
  const before = await barAt(page);
  await frame.locator('#scroller').hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(() => barAt(page)).toBeGreaterThan(before);

  // A key in it, with the pointer away: it keeps the focus, so it runs on, and the key scrolls the box.
  await frame.locator('#scroller').click();
  await leaveTheScreen(page);
  const at = await barAt(page);
  await page.keyboard.press('End');
  await expect.poll(() => barAt(page)).toBeGreaterThan(at);
  await runsAtOnce();
});
