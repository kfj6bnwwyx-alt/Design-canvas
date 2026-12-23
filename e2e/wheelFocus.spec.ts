import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, clearComments, connectClaude, open, screen, view } from './helpers.ts';

clearBoardBeforeEach();

// The wheel pans the board over anything not chosen, and scrolls in what was (src/shared/wheelGesture.ts).

/** Long enough that the wheel has let go of the last gesture (WHEEL_QUIET_MS). */
const quiet = (page: Page) => page.waitForTimeout(300);

/** The page's activity feed, a box that scrolls, with the pointer over it. */
async function overFeed(page: Page) {
  const feed = screen(page, 0).locator('.feed');
  const box = await feed.boundingBox();
  if (!box) throw new Error('feed not visible');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  return feed;
}

/** A spot on the empty board, clear of the screens and the controls over it. */
async function emptyBoard(page: Page): Promise<[number, number]> {
  const spot = await page.evaluate(() => {
    const stage = document.querySelector('.stage')?.getBoundingClientRect();
    if (!stage) return null;
    for (let y = stage.top + 40; y < stage.bottom - 80; y += 20) {
      for (let x = stage.left + 20; x < stage.right - 20; x += 20) {
        const el = document.elementFromPoint(x, y);
        if (el?.matches('.stage, .world')) return [x, y] as [number, number];
      }
    }
    return null;
  });
  if (!spot) throw new Error('no empty board on screen');
  return spot;
}

const scrollTop = (feed: Awaited<ReturnType<typeof overFeed>>) => feed.evaluate((el) => el.scrollTop);

/** Whether a wheel pans the board (and leaves the feed alone). */
async function wheelPans(page: Page, dx = 0, dy = 40) {
  const feed = await overFeed(page);
  const before = { view: await view(page), top: await scrollTop(feed) };
  await page.mouse.wheel(dx, dy);
  await expect.poll(() => view(page)).not.toBe(before.view);
  expect(await scrollTop(feed)).toBe(before.top);
}

/** Whether a wheel scrolls the feed (and leaves the board alone). */
async function wheelScrollsFeed(page: Page) {
  const feed = await overFeed(page);
  const before = { view: await view(page), top: await scrollTop(feed) };
  await page.mouse.wheel(0, 40);
  await expect.poll(() => scrollTop(feed)).toBeGreaterThan(before.top);
  expect(await view(page)).toBe(before.view);
}

/** The page in screen 0 posts a flood of made-up wheels, as its inspector would. */
const floodWheels = (page: Page) =>
  screen(page, 0)
    .locator('body')
    .evaluate(() => {
      for (let i = 0; i < 1000; i++) {
        parent.postMessage(
          { channel: 'canvas', type: 'wheel', wheel: { dx: 0, dy: 1e9, zoom: false }, x: 0, y: 0 },
          '*',
        );
      }
    });

test('the wheel pans across a screen until it is chosen, then scrolls in it, until it is let go', async ({ page }) => {
  await open(page);
  await wheelPans(page);

  // Clicking in the page selects there: the screen is chosen.
  await quiet(page);
  await screen(page, 0).locator('.feed li').first().click();
  await expect(page.locator('.sel-name')).toBeVisible();
  await wheelScrollsFeed(page);

  // Zoom always goes to the board.
  await quiet(page);
  const before = await view(page);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('ControlOrMeta');
  await expect.poll(() => view(page)).not.toBe(before);

  // Esc lets go of it.
  await quiet(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.sel-name')).toHaveCount(0);
  await quiet(page);
  await wheelPans(page);
});

test('a pan that comes onto the chosen screen keeps panning', async ({ page }) => {
  await open(page);
  await page.locator('.device-name').first().click();
  await quiet(page);
  await wheelScrollsFeed(page);
  await quiet(page);

  // Start on the empty board, then carry on over the feed, with no pause between.
  const feed = screen(page, 0).locator('.feed');
  const box = await feed.boundingBox();
  if (!box) throw new Error('no feed');
  const top = await scrollTop(feed);
  const empty = await emptyBoard(page);
  const start = await view(page);
  await page.mouse.move(...empty);
  await page.mouse.wheel(0, 2);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await view(page);
  for (let i = 0; i < 4; i++) await page.mouse.wheel(0, 2);
  await expect.poll(() => view(page)).not.toBe(before);
  expect(await scrollTop(feed)).toBe(top);
  expect(before).not.toBe(start);
});

test('in Interact mode a click into the page chooses it, and a click on the board lets go', async ({ page }) => {
  await open(page);
  await page.keyboard.press('i');
  await wheelPans(page);
  await quiet(page);
  await screen(page, 0).locator('.feed li').first().click();
  await wheelScrollsFeed(page);

  await quiet(page);
  await page.mouse.click(...(await emptyBoard(page)));
  await quiet(page);
  await wheelPans(page);

  // And chosen again by the next click into it.
  await quiet(page);
  await screen(page, 0).locator('.feed li').first().click();
  await wheelScrollsFeed(page);
});

test('in Comment mode the click that drops a comment chooses the screen for the wheel, until it is let go', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('c');
  await wheelPans(page);
  await quiet(page);

  // The click comments on the element and picks nothing, but the screen is chosen for scrolling.
  await screen(page, 0).locator('.feed li').first().click();
  await expect(page.getByRole('textbox', { name: 'Comment' })).toBeVisible();
  await expect(page.locator('.sel-name')).toHaveCount(0);
  await wheelScrollsFeed(page);

  // Esc lets go of it, and drops the unfinished comment.
  await quiet(page);
  await page.keyboard.press('Escape');
  await quiet(page);
  await wheelPans(page);

  // A press on the empty board lets go too.
  await quiet(page);
  await screen(page, 0).locator('.feed li').first().click();
  await wheelScrollsFeed(page);
  await quiet(page);
  await page.mouse.click(...(await emptyBoard(page)));
  await quiet(page);
  await wheelPans(page);
});

test('in Comment mode a screen chosen by its name scrolls under the wheel, and one that is not lets the board pan', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('c');
  await wheelPans(page);
  await quiet(page);

  await page.locator('.device-name').first().click();
  await quiet(page);
  await wheelScrollsFeed(page);

  // Several wheels in a row, each one, scroll: none is lost to the screen's edge ring (FrameEdge.tsx).
  const feed = await overFeed(page);
  for (let i = 0; i < 3; i++) {
    await quiet(page);
    const before = await scrollTop(feed);
    await page.mouse.wheel(0, 20);
    await expect.poll(() => scrollTop(feed)).toBeGreaterThan(before);
  }
});

test('in Comment mode a comment pins to an element that was below the fold, and its pin follows the page', async ({
  page,
}) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  const feed = await overFeed(page);
  const last = feed.locator('li').last();
  const outside = async () => {
    const [box, li] = await Promise.all([feed.boundingBox(), last.boundingBox()]);
    return !!box && !!li && li.y > box.y + box.height;
  };
  expect(await outside()).toBe(true);

  // Choose the screen, scroll its feed to the end with the wheel, and comment on the last item.
  await page.locator('.device-name').first().click();
  await quiet(page);
  await overFeed(page);
  await page.mouse.wheel(0, 1000);
  await expect.poll(() => outside()).toBe(false);
  await last.click();
  const box = page.getByRole('textbox', { name: 'Comment' });
  await box.fill('The last item');
  await page.getByRole('button', { name: 'Post' }).click();
  const pin = page.locator('.comment-pin[data-thread]');
  await expect(pin).toHaveCount(1);

  // The pin sits on the item: the corner it points with, bottom left, is inside the item's box.
  const onItem = async () => {
    const [p, li] = await Promise.all([pin.boundingBox(), last.boundingBox()]);
    if (!p || !li) return false;
    const [x, y] = [p.x, p.y + p.height];
    return x >= li.x - 1 && x <= li.x + li.width + 1 && y >= li.y - 1 && y <= li.y + li.height + 1;
  };
  await expect.poll(onItem).toBe(true);

  // Scrolling back up moves the item, and the pin goes with it.
  const at = (await pin.boundingBox())?.y;
  await quiet(page);
  await page.mouse.wheel(0, -1000);
  await expect.poll(async () => (await pin.boundingBox())?.y).not.toBe(at);
  await clearComments(page);
});

test('a page cannot pan the board further than a real wheel would, nor at all with the pointer elsewhere', async ({
  page,
}) => {
  await open(page);
  const flood = () => floodWheels(page);
  const y = (t: string) => Number(/translate\([^,]+,\s*(-?[\d.]+)px\)/.exec(t)?.[1] ?? Number.NaN);

  await page.mouse.move(...(await emptyBoard(page)));
  const before = await view(page);
  await flood();
  await page.waitForTimeout(300);
  expect(await view(page)).toBe(before);

  await overFeed(page);
  await flood();
  await expect.poll(() => view(page)).not.toBe(before);
  // At most a fling's worth in the moment, not a billion pixels.
  expect(y(before) - y(await view(page))).toBeLessThanOrEqual(8001);
});

test('a page that focuses itself in Interact mode is not chosen by it', async ({ page }) => {
  await open(page);
  await page.keyboard.press('i');
  await overFeed(page);
  await screen(page, 0)
    .locator('.feed')
    .evaluate((el) => {
      (el as HTMLElement).tabIndex = -1;
      (el as HTMLElement).focus();
    });
  await expect.poll(() => page.evaluate(() => document.activeElement?.tagName)).toBe('IFRAME');
  await quiet(page);
  await wheelPans(page);
});

test('the board keeps panning while screens pass under a still pointer', async ({ page }) => {
  await open(page);
  await overFeed(page);
  const x = (t: string) => Number(/translate\((-?[\d.]+)px/.exec(t)?.[1] ?? Number.NaN);
  const start = x(await view(page));
  for (let i = 0; i < 40; i++) await page.mouse.wheel(60, 0);
  // Every wheel pans, over the screen it started on, the gaps and the screens that come under the pointer.
  await expect.poll(async () => start - x(await view(page))).toBeGreaterThanOrEqual(40 * 60 - 1);
});

test('a scroll in the chosen screen holds the board still if the pointer drifts off mid-gesture', async ({ page }) => {
  await open(page);
  await page.locator('.device-name').first().click();
  await quiet(page);
  const empty = await emptyBoard(page);
  const feed = await overFeed(page);
  const before = await view(page);
  // What two wheels over the page scroll it by, read in a gesture of their own, once both have landed.
  await page.mouse.wheel(0, 10);
  await page.mouse.wheel(0, 10);
  await quiet(page);
  const direct = await scrollTop(feed);
  expect(direct).toBeGreaterThan(0);
  // One gesture with no pause as long as the quiet window: a pause that long would end it.
  await page.mouse.wheel(0, 10);
  await page.mouse.wheel(0, 10);
  // Both have landed before the pointer goes: a step still landing as the board's first one comes can be lost.
  await expect.poll(() => scrollTop(feed), { intervals: [5] }).toBe(direct * 2);
  await page.mouse.move(...empty);
  for (let i = 0; i < 3; i++) await page.mouse.wheel(0, 10);
  // The rest of the gesture goes on scrolling the page, by what a wheel over it would, and the board stays put.
  await quiet(page);
  expect(Math.abs((await scrollTop(feed)) - direct * 3.5)).toBeLessThan(2);
  expect(await view(page)).toBe(before);
  // A new gesture there pans.
  await page.mouse.wheel(0, 10);
  await expect.poll(() => view(page)).not.toBe(before);
});

test('a screen whose page has no inspector never catches the wheel', async ({ page }) => {
  // The app answers with something that isn't a page: nothing in the screen can forward the wheel.
  await page.route('http://localhost:4420/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', body: 'not a page\n'.repeat(500) }),
  );
  await page.goto('/__canvas/');
  const frame = page.locator('.device iframe').first();
  await expect(frame).toBeVisible();
  await page.waitForTimeout(1000);
  const box = await frame.boundingBox();
  if (!box) throw new Error('no screen');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  const before = await view(page);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => view(page)).not.toBe(before);
});

test('a page cannot move the board while something of the board’s is over it under the pointer', async ({ page }) => {
  await open(page);
  // The screen's menu opens over the screen; the pointer rests on the menu, inside the screen's box.
  await page.locator('.device-name').first().click({ button: 'right' });
  const menu = page.getByRole('menu').first();
  await expect(menu).toBeVisible();
  const box = await menu.boundingBox();
  if (!box) throw new Error('no menu');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 8);
  const before = await view(page);
  await floodWheels(page);
  await page.waitForTimeout(300);
  expect(await view(page)).toBe(before);
});

test('a screen whose page navigates itself to something with no inspector stops catching the wheel', async ({
  page,
}) => {
  await page.route('http://localhost:4420/plain.txt', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', body: 'not a page\n'.repeat(500) }),
  );
  await open(page);
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      location.href = '/plain.txt';
    });
  await expect(screen(page, 0).locator('body')).toContainText('not a page');
  await page.waitForTimeout(2000);
  const frame = await page.locator('.device iframe').first().boundingBox();
  if (!frame) throw new Error('no screen');
  await page.mouse.move(frame.x + frame.width / 2, frame.y + frame.height / 2);
  const before = await view(page);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => view(page)).not.toBe(before);
});

// The canvas under test keeps its project's documents here (playwright.config.ts: --project fixtures/vite-react).
const DOCS = process.env.CANVAS_E2E_DOCS ?? 'fixtures/vite-react/.canvas/docs';

test('a pan never stalls on the edge of a screen, where the board and the page each think the other has the pointer', async ({
  page,
}) => {
  await open(page);
  // Zoomed out, screens' edges fall between pixels. On the last pixel before one, the board's hit test gives the
  // wheel to the page, whose own puts it outside the page: nobody got it, and the pan stopped there for good.
  await page.mouse.move(5, 5);
  const between = () =>
    page.evaluate(() =>
      [...document.querySelectorAll('.device iframe')].flatMap((f) => {
        const r = f.getBoundingClientRect();
        const x = Math.floor(r.left);
        const y = Math.round(r.top + Math.min(r.height, innerHeight - r.top) / 2);
        return x < r.left - 0.01 && x > 0 && y > 0 && y < innerHeight ? [[x, y]] : [];
      }),
    );
  let spots = await between();
  for (let i = 0; i < 6 && !spots.length; i++) {
    await page.keyboard.press('Minus');
    await page.waitForTimeout(400);
    spots = await between();
  }
  expect(spots.length, 'a screen whose edge falls between pixels').toBeGreaterThan(0);
  // The board's: the page would get a wheel there that it can't place.
  const hits = await page.evaluate((at) => at.map(([x, y]) => document.elementFromPoint(x, y)?.nodeName), spots);
  expect(hits).not.toContain('IFRAME');
  for (const [x, y] of spots) {
    await page.mouse.move(5, 5);
    await quiet(page);
    await page.mouse.move(x, y);
    const before = await view(page);
    await page.mouse.wheel(0, 30);
    await expect.poll(() => view(page), `a wheel at ${x}, ${y}`).not.toBe(before);
    await page.mouse.wheel(0, -30);
  }
});

test.describe('a page with a frame of its own', () => {
  /** One screen showing fixtures/vite-react/nested.html. */
  async function openNested(page: Page, query = '') {
    const board = {
      version: 2,
      frames: [{ id: 'f_nest', path: `/nested.html${query}`, device: 'Laptop', x: 0, y: 0 }],
    };
    await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
    await page.goto('/__canvas/');
    await expect(screen(page, 0).locator('#title')).toBeVisible();
    await expect(page.locator('.device iframe').first()).not.toHaveClass(/is-unheard/);
  }
  const INNER = 'iframe.inner';
  /** A frame from the fixture's own server, another port of the same host (nested-inner.html). */
  const OTHER = 'iframe.other';
  const frameIn = (page: Page, frame = INNER) => screen(page, 0).locator(frame);
  const inner = (page: Page) => frameIn(page);
  const innerTop = (page: Page, frame = INNER) =>
    frameIn(page, frame)
      .contentFrame()
      .locator('body')
      .evaluate((b) => b.ownerDocument.scrollingElement?.scrollTop ?? 0);
  async function overInner(page: Page, frame = INNER) {
    const box = await frameIn(page, frame).boundingBox();
    if (!box) throw new Error(`no ${frame}`);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  }
  /** Whether the frame inside the page's component takes the pointer. */
  const playerPointer = (page: Page) =>
    screen(page, 0)
      .locator('#component')
      .evaluate((el) => getComputedStyle(el.shadowRoot?.querySelector('iframe') as Element).pointerEvents);
  /** Whether the frame in a component whose root nothing made with `attachShadow` takes the pointer. */
  const declaredPointer = (page: Page) =>
    screen(page, 0)
      .locator('#declared')
      .evaluate((el) => getComputedStyle(el.shadowRoot?.querySelector('iframe') as Element).pointerEvents);
  /** Sets in a declarative shadow root, as a streamed or hydrated `<template shadowrootmode>` comes. */
  const declareLate = (page: Page) =>
    screen(page, 0)
      .locator('body')
      .evaluate((body) => {
        const holder = body.ownerDocument.createElement('div');
        body.append(holder);
        (holder as unknown as { setHTMLUnsafe(html: string): void }).setHTMLUnsafe(
          '<div id="declared"><template shadowrootmode="open"><iframe title="Declared" srcdoc="declared"></iframe></template></div>',
        );
      });
  /** A wheel over one of the page's own frames scrolls it, and leaves the board alone. */
  async function wheelScrollsInner(page: Page, frame = INNER) {
    await quiet(page);
    await overInner(page, frame);
    const before = { view: await view(page), top: await innerTop(page, frame) };
    await page.mouse.wheel(0, 40);
    await expect.poll(() => innerTop(page, frame)).toBeGreaterThan(before.top);
    expect(await view(page)).toBe(before.view);
  }
  /** Lets go of the screen and checks a wheel over `frame` pans the board again. */
  async function letGo(page: Page, frame = INNER) {
    await page.mouse.click(...(await emptyBoard(page)));
    await quiet(page);
    await overInner(page, frame);
    const before = await view(page);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => view(page)).not.toBe(before);
    await quiet(page);
  }

  test('its frame pans the board until the screen is chosen, then scrolls; Inspect picks the frame', async ({
    page,
  }) => {
    await openNested(page);
    expect(await inner(page).evaluate((f) => getComputedStyle(f).pointerEvents)).toBe('none');
    expect(await playerPointer(page)).toBe('none');
    await declareLate(page);
    await expect.poll(() => declaredPointer(page)).toBe('none');
    await overInner(page);
    let before = await view(page);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => view(page)).not.toBe(before);
    expect(await innerTop(page)).toBe(0);

    // A pan from the board carries on across it, too.
    await quiet(page);
    await page.mouse.move(...(await emptyBoard(page)));
    await page.mouse.wheel(0, 5);
    await overInner(page);
    before = await view(page);
    await page.mouse.wheel(0, 20);
    await expect.poll(() => view(page)).not.toBe(before);

    // Inspect picks the frame itself, though it takes no pointer.
    await quiet(page);
    await overInner(page);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator('.panel')).toContainText('iframe.inner');

    // Chosen now: the frame scrolls, and the board stays put.
    await wheelScrollsInner(page);
    expect(await playerPointer(page)).toBe('auto');
    expect(await declaredPointer(page)).toBe('auto');

    // Let go, it pans again; chosen again by its name, it scrolls again.
    await page.mouse.click(...(await emptyBoard(page)));
    await quiet(page);
    await overInner(page);
    before = await view(page);
    await page.mouse.wheel(0, 40);
    await expect.poll(() => view(page)).not.toBe(before);
    // Its name is above the board's top edge by now: pan it into sight.
    await quiet(page);
    await page.mouse.move(...(await emptyBoard(page)));
    await page.mouse.wheel(0, -200);
    await quiet(page);
    await page.locator('.device-name').first().click();
    await wheelScrollsInner(page);
  });

  test('a frame from another port of the same host scrolls once its screen is chosen, however it was chosen', async ({
    page,
  }) => {
    await openNested(page);
    await expect(frameIn(page, OTHER).contentFrame().locator('body')).toContainText('another port');
    // By its name.
    await page.locator('.device-name').first().click();
    await wheelScrollsInner(page, OTHER);
    await letGo(page, OTHER);
    // By Inspect picking the frame.
    await overInner(page, OTHER);
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator('.panel')).toContainText('iframe.other');
    await wheelScrollsInner(page, OTHER);
    await letGo(page, OTHER);
    // By a click into it in Interact.
    await page.keyboard.press('i');
    await overInner(page, OTHER);
    await page.mouse.down();
    await page.mouse.up();
    await wheelScrollsInner(page, OTHER);
  });

  test('in Interact a click chooses the screen though the page keeps focus from moving', async ({ page }) => {
    await openNested(page, '?pd');
    await page.keyboard.press('i');
    await wheelPans(page);
    await quiet(page);
    await screen(page, 0).locator('.feed li').nth(2).click();
    await wheelScrollsFeed(page);
  });

  /** The line saying a click didn't reach the frame (src/shell/ClickAgain.tsx). */
  const hint = (page: Page) => page.getByText('Click again to use this');

  test('in Interact a click in the page’s own frame chooses the screen, and the frame scrolls', async ({ page }) => {
    await openNested(page);
    await page.keyboard.press('i');
    await quiet(page);
    await overInner(page);
    await page.mouse.down();
    await page.mouse.up();
    await wheelScrollsFeed(page);
    await wheelScrollsInner(page);
  });

  test('in Interact the click that chooses the screen reaches an element of the page’s own frame', async ({ page }) => {
    await openNested(page);
    await page.keyboard.press('i');
    await quiet(page);
    const box = await frameIn(page, INNER).boundingBox();
    if (!box) throw new Error('no frame');
    // The frame's field is at its top left, inside its 2px border.
    await page.mouse.click(box.x + 2 + 20, box.y + 2 + 10);
    await expect(frameIn(page, INNER).contentFrame().locator('#f')).toBeFocused();
    await wheelScrollsFeed(page);
    // It reached the frame, so there is nothing to explain.
    await expect(hint(page)).toHaveCount(0);
  });

  test('in Interact the click that chooses the screen does not reach a frame from another site, the next does', async ({
    page,
  }) => {
    await openNested(page);
    await page.keyboard.press('i');
    await quiet(page);
    const clicks = () =>
      frameIn(page, OTHER)
        .contentFrame()
        .locator('body')
        .evaluate((b) => Number(b.dataset.clicks ?? 0));
    const box = await frameIn(page, OTHER).boundingBox();
    if (!box) throw new Error('no frame');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(hint(page)).toBeVisible();
    expect(await clicks()).toBe(0);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    // Sooner than the line's own 3 s: the press took it away.
    await expect(hint(page)).toHaveCount(0, { timeout: 1500 });
    await expect.poll(clicks).toBe(1);
  });

  test('in Interact the line about a frame from another site goes on a press on the board', async ({ page }) => {
    await openNested(page);
    await page.keyboard.press('i');
    await quiet(page);
    const box = await frameIn(page, OTHER).boundingBox();
    if (!box) throw new Error('no frame');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(hint(page)).toBeVisible();
    await page.mouse.click(...(await emptyBoard(page)));
    await expect(hint(page)).toHaveCount(0, { timeout: 1500 });
  });

  test('in Interact Esc in the page’s own frame lets go too, unless the frame’s page has a use for it', async ({
    page,
  }) => {
    await openNested(page);
    await page.keyboard.press('i');
    await quiet(page);
    await overInner(page);
    await page.mouse.down();
    await page.mouse.up();
    await wheelScrollsFeed(page);
    // Chosen, the frame takes the pointer: a click in it puts the keyboard there.
    await overInner(page);
    await page.mouse.down();
    await page.mouse.up();

    // Typed into a field of the frame's, Esc is the field's.
    await frameIn(page).contentFrame().locator('#f').click();
    await page.keyboard.type('abc');
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelScrollsFeed(page);

    // Pressed in the frame's page itself, with the keyboard focus there, it lets go.
    await overInner(page);
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelPans(page);

    // A frame added to the page later is heard too.
    await quiet(page);
    await screen(page, 0).locator('.feed li').nth(2).click();
    await wheelScrollsFeed(page);
    await screen(page, 0)
      .locator('body')
      .evaluate((body) => {
        const late = body.ownerDocument.createElement('iframe');
        late.className = 'late';
        late.style.cssText = 'display:block;width:320px;height:160px';
        late.srcdoc = '<body style="margin:0"><div style="height:3000px">late</div></body>';
        body.prepend(late);
      });
    await expect(frameIn(page, 'iframe.late').contentFrame().locator('body')).toContainText('late');
    await quiet(page);
    await overInner(page, 'iframe.late');
    await page.mouse.down();
    await page.mouse.up();
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelPans(page);
  });

  test('in Interact Esc in the page lets go, unless the page has a use for it', async ({ page }) => {
    await openNested(page);
    await page.keyboard.press('i');
    await screen(page, 0).locator('.feed li').nth(2).click();
    await wheelScrollsFeed(page);

    // Typed into a field, Esc is the field's.
    await screen(page, 0).locator('#field').click();
    await page.keyboard.type('abc');
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelScrollsFeed(page);

    await screen(page, 0).locator('.feed li').nth(2).click();
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelPans(page);
  });

  test('in Interact Esc lets go past a menu button left expanded after its menu closed, not while the menu shows', async ({
    page,
  }) => {
    await openNested(page, '?stale');
    await page.keyboard.press('i');
    await screen(page, 0).locator('.feed li').nth(2).click();
    await wheelScrollsFeed(page);
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelPans(page);

    // The same button with its menu showing: Esc is the menu's.
    await openNested(page, '?open');
    await page.keyboard.press('i');
    await screen(page, 0).locator('.feed li').nth(2).click();
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelScrollsFeed(page);
  });

  test('a board key used from a page in Interact closes the page’s own open menu first', async ({ page }) => {
    await openNested(page, '?keymenu');
    await page.keyboard.press('i');
    const button = screen(page, 0).locator('#menu-button');
    const menu = screen(page, 0).locator('#menu');
    await screen(page, 0).locator('#title').click();
    await button.click();
    await expect(menu).toBeVisible();
    const zoom = await page.locator('.zoom-menu .menu-select').textContent();
    await page.keyboard.press('ControlOrMeta+=');
    await expect(menu).toBeHidden();
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.zoom-menu .menu-select')).not.toHaveText(zoom ?? '');
  });

  test('in Interact Esc that closes a plain menu of the page’s is the page’s, and with none open lets go', async ({
    page,
  }) => {
    await openNested(page, '?plainmenu');
    await page.keyboard.press('i');
    await screen(page, 0).locator('#plain-toggle').click();
    await expect(screen(page, 0).locator('#plain')).toBeVisible();
    await wheelScrollsFeed(page);
    // The menu has no mark of being open, and closes on the key: Esc was its, and the screen stays chosen.
    await page.keyboard.press('Escape');
    await expect(screen(page, 0).locator('#plain')).toBeHidden();
    await quiet(page);
    await wheelScrollsFeed(page);
    // With nothing open Esc lets go as it always did.
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelPans(page);
  });

  for (const [query, how] of [
    ['?flowmenu', 'that a press opened'],
    ['?hovermenu', 'that opened under the pointer'],
  ]) {
    test(`in Interact Esc that closes a menu in the page’s flow ${how} is the page’s`, async ({ page }) => {
      await openNested(page, query);
      await page.keyboard.press('i');
      const menu = screen(page, 0).locator('#flow-menu');
      await screen(page, 0).locator('#flow-toggle').hover();
      if (query === '?hovermenu') await expect(menu).toBeVisible();
      await screen(page, 0).locator('#flow-toggle').click();
      await expect(menu).toBeVisible();
      await wheelScrollsFeed(page);
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await quiet(page);
      await wheelScrollsFeed(page);
      // With nothing open Esc lets go as it always did.
      await page.keyboard.press('Escape');
      await quiet(page);
      await wheelPans(page);
    });
  }

  test('in Interact Esc lets go past a plain box of the page’s that did not close on it', async ({ page }) => {
    await openNested(page, '?plainstuck');
    await page.keyboard.press('i');
    await screen(page, 0).locator('#plain-toggle').click();
    await expect(screen(page, 0).locator('#plain')).toBeVisible();
    await wheelScrollsFeed(page);
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelPans(page);
  });

  for (const [query, how] of [
    ['?fademenu', 'fades shut'],
    ['?slidemenu', 'slides out of the window'],
    ['?removemenu', 'is taken out after its animation'],
    ['?scriptmenu', 'is faded by a script'],
  ]) {
    test(`in Interact Esc that closes a menu which ${how} is the page’s`, async ({ page }) => {
      await openNested(page, query);
      await page.keyboard.press('i');
      const box = screen(page, 0).locator('#plain');
      await screen(page, 0).locator('#plain-toggle').click();
      await expect(box).toBeVisible();
      await wheelScrollsFeed(page);
      await page.keyboard.press('Escape');
      // Gone from sight: out of the page, clear, or past the window's edge.
      const gone = () =>
        screen(page, 0)
          .locator('body')
          .evaluate(() => {
            const el = document.getElementById('plain');
            return !el || getComputedStyle(el).opacity === '0' || el.getBoundingClientRect().left >= innerWidth;
          });
      await expect.poll(gone).toBe(true);
      await quiet(page);
      await wheelScrollsFeed(page);
      // With nothing open Esc lets go as it always did.
      await page.keyboard.press('Escape');
      await quiet(page);
      await wheelPans(page);
    });
  }

  test('in Interact Esc lets go past a box of the page’s that only moved on it', async ({ page }) => {
    await openNested(page, '?shakemenu');
    await page.keyboard.press('i');
    await screen(page, 0).locator('#plain-toggle').click();
    await expect(screen(page, 0).locator('#plain')).toBeVisible();
    await wheelScrollsFeed(page);
    await page.keyboard.press('Escape');
    // Told a little after the box is still again: until then the screen keeps the wheel.
    await expect(async () => {
      await quiet(page);
      await overFeed(page);
      const before = await view(page);
      await page.mouse.wheel(0, 4);
      await expect.poll(() => view(page), { timeout: 500 }).not.toBe(before);
    }).toPass();
  });

  test('in Interact Esc is the page’s while a dialog is open in a component’s shadow root', async ({ page }) => {
    await openNested(page, '?dialog');
    await page.keyboard.press('i');
    await screen(page, 0).locator('.feed li').nth(2).click();
    await page.keyboard.press('Escape');
    await quiet(page);
    await wheelScrollsFeed(page);
  });
});

test.describe('a document card', () => {
  test.afterEach(() => fs.rm(DOCS, { recursive: true, force: true }));

  test('pans when not selected, and scrolls its wide code once selected', async ({ page }) => {
    await open(page);
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4410/__canvas/mcp')));
    const wide = `${'wide '.repeat(80)}end`;
    await client.callTool({ name: 'write_doc', arguments: { title: 'Wide code', text: `\`\`\`\n${wide}\n\`\`\`` } });
    await client.close();
    const code = page.locator('.doc-card .md pre');
    await expect(code).toBeVisible();
    await page.keyboard.press('Shift+1');
    await quiet(page);

    const overCode = async () => {
      const box = await code.boundingBox();
      if (!box) throw new Error('code not visible');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    };
    const left = () => code.evaluate((el) => el.scrollLeft);

    await overCode();
    let before = await view(page);
    await page.mouse.wheel(40, 0);
    await expect.poll(() => view(page)).not.toBe(before);
    expect(await left()).toBe(0);

    await quiet(page);
    await page.locator('.doc-card').click();
    await expect(page.locator('.doc-card')).toHaveClass(/is-selected/);
    await overCode();
    before = await view(page);
    await page.mouse.wheel(40, 0);
    await expect.poll(left).toBeGreaterThan(0);
    expect(await view(page)).toBe(before);

    await quiet(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.doc-card')).not.toHaveClass(/is-selected/);
    await quiet(page);
    await overCode();
    before = await view(page);
    const at = await left();
    await page.mouse.wheel(40, 0);
    await expect.poll(() => view(page)).not.toBe(before);
    expect(await left()).toBe(at);
  });
});

test('a screen taken off the board and brought back by undo is not still the one clicked into', async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  await claude.callTool({ name: 'add_screen', arguments: { page: '/a' } });
  await expect(page.locator('.device')).toHaveCount(2);
  // Click into the first screen in Interact, so a plain wheel scrolls in it.
  await page.keyboard.press('i');
  const feed = await overFeed(page);
  const box = await feed.boundingBox();
  if (!box) throw new Error('feed not visible');
  await page.mouse.click(box.x + box.width / 2, box.y + 8);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => scrollTop(feed)).toBeGreaterThan(0);
  await quiet(page);

  await claude.callTool({ name: 'remove_screen', arguments: { page: '/' } });
  await expect(page.locator('.device')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
  // Back, and nobody is in it: the wheel pans the board, over the feed too.
  const back = page.locator('.device iframe').first();
  await expect(back.contentFrame().locator('.feed')).toBeVisible();
  await quiet(page);
  await wheelPans(page);
  await claude.close();
});

test('in Interact mode Tab into a screen’s page chooses it, as a click does', async ({ page }) => {
  await open(page);
  await page.keyboard.press('i');
  await quiet(page);
  await wheelPans(page);

  // Select the screen by its name, then Tab until the focus is in its page: only the selected screen is a tab stop.
  await page.locator('.device-name').first().click();
  for (let i = 0; i < 60; i++) {
    if (await page.evaluate(() => document.activeElement?.tagName === 'IFRAME')) break;
    await page.keyboard.press('Tab');
  }
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('IFRAME');
  await quiet(page);
  await wheelScrollsFeed(page);
});
