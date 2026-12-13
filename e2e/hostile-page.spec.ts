import fs from 'node:fs/promises';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, open, screen, view } from './helpers.ts';

clearBoardBeforeEach();

declare global {
  interface Window {
    __navigation?: string;
  }
}

const body = (page: Page) => screen(page, 0).locator('body');

/** Post from inside the page, as a script of its own could, with the canvas's channel on it. */
const forge = (page: Page, message: Record<string, unknown>) =>
  body(page).evaluate((_, msg) => window.parent.postMessage({ channel: 'canvas', ...msg }, '*'), message);

/** Messages are handled in order, so once this valid one has moved the board the ones before it have been seen. */
async function settled(page: Page) {
  const before = await view(page);
  await forge(page, { type: 'pan-by', dx: 25, dy: 25 });
  await expect.poll(() => view(page)).not.toBe(before);
}

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';

test("a page's script can't navigate the canvas away", async ({ page }) => {
  await open(page);
  const canvas = page.url();
  await body(page).evaluate(() => {
    document.addEventListener('click', () => {
      try {
        // biome-ignore lint/style/noNonNullAssertion: the page is framed, so it has a top
        window.top!.location.href = 'http://localhost:4420/elsewhere';
        window.__navigation = 'went';
      } catch (err) {
        window.__navigation = `refused: ${(err as Error).name}`;
      }
    });
  });

  // In Interact mode the page gets the click, and with it the user activation that lets a frame navigate the top.
  await page.keyboard.press('i');
  await screen(page, 0).locator('.card-header').click();

  await expect.poll(() => body(page).evaluate(() => window.__navigation)).toMatch(/^refused/);
  expect(page.url()).toBe(canvas);
  await expect(page.locator('.stage')).toBeVisible();
});

test('the page still runs as itself: storage, and the shell sending it elsewhere', async ({ page }) => {
  await open(page);
  // Same-origin storage is what `allow-same-origin` is there for.
  const stored = await body(page).evaluate(() => {
    localStorage.setItem('canvas-e2e', 'kept');
    return localStorage.getItem('canvas-e2e');
  });
  expect(stored).toBe('kept');

  // The shell moving the frame is the shell's doing, and the sandbox doesn't stand in its way.
  await page.locator('.device-label').click();
  const path = page.getByRole('combobox', { name: 'Page path' });
  await path.fill('/?moved=1');
  await path.press('Enter');
  await expect.poll(() => body(page).evaluate(() => location.search)).toBe('?moved=1');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
});

test("a forged message is dropped, and doesn't take the board down", async ({ page }) => {
  await open(page);

  await forge(page, { type: 'selected' });
  await forge(page, { type: 'selected', element: {} });
  await forge(page, { type: 'selected', element: { id: 'x', tag: 'div', styles: null, rect: 'nope' } });
  await forge(page, { type: 'ready', url: 'not a url', title: 7 });
  await forge(page, { type: 'nonsense' });
  await settled(page);

  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.placeholder')).toContainText('Nothing selected');

  // And the canvas carries on working.
  await screen(page, 0).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
});

test("a forged address doesn't move the screen, or lose it on reload", async ({ page }) => {
  await open(page);
  await page.locator('.device-label').click();
  const path = page.getByRole('combobox', { name: 'Page path' });
  await expect(path).toHaveValue('/');

  await forge(page, { type: 'navigated', url: 'foo:@evil.example/', title: 'Gone' });
  await forge(page, { type: 'ready', url: 'foo:@evil.example/', title: 'Gone' });
  await forge(page, { type: 'navigated', url: 'http://evil.example/somewhere', title: 'Gone' });
  await settled(page);
  await expect(path).toHaveValue('/');

  await page.reload();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
  await page.locator('.device-label').click();
  await expect(path).toHaveValue('/');
});

test('a draft asks for nothing elsewhere on its own, even with a link no policy stops', async ({ page }) => {
  const asked: string[] = [];
  const listener = http.createServer((req, res) => {
    asked.push(req.url ?? '');
    res.writeHead(200, { 'content-type': 'text/html' }).end('<p>hi</p>');
  });
  await new Promise<void>((resolve) => listener.listen(0, '127.0.0.1', resolve));
  const { port } = listener.address() as AddressInfo;
  const away = `http://127.0.0.1:${port}/away?secret=1`;
  await open(page);
  const claude = await connectClaude();
  const html = `<!doctype html><html><head><title>Leaky</title>
    <link rel="prerender" href="${away}"><link rel="pre&#114;ender" href="${away}">
    <meta http-equiv="refresh" content="0;url=${away}"></head>
    <body><h1 class="draft-heading">Leaky</h1>
    <iframe hidden srcdoc="<link rel=prerender href='${away}'>"></iframe></body></html>`;
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Leaky', html } });
  await claude.close();
  try {
    await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Leaky');
    // Asking would have happened by now, as the page is up: give it a moment to arrive.
    await page.waitForTimeout(1000);
    expect(asked).toEqual([]);
  } finally {
    listener.close();
    await fs.rm(DRAFTS, { recursive: true, force: true });
  }
});

test("a page of the app can't write to a draft by saying it's on one", async ({ page }) => {
  await open(page);
  const claude = await connectClaude();
  const html =
    '<!doctype html><html><head><title>Plans</title></head><body><h1 class="draft-heading">Plans</h1></body></html>';
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Pricing', html } });
  await claude.close();
  await expect(screen(page, 1).locator('.draft-heading')).toHaveText('Plans');
  const file = `${DRAFTS}/pricing.html`;
  const before = await fs.readFile(file, 'utf8');

  try {
    // An address on its own origin is believed, so the screen now says it's on the draft, while the page is still the app's.
    const url = await body(page).evaluate(() => `${location.origin}/__canvas-draft/pricing`);
    await forge(page, { type: 'navigated', url, title: 'Plans' });
    await settled(page);
    await forge(page, { type: 'draft-text', path: [0], text: 'Plans', html: 'Forged' });
    await settled(page);

    // A write would be on its way by now: give it the time one takes, then read what's there.
    await page.waitForTimeout(500);
    expect(await fs.readFile(file, 'utf8')).toBe(before);
  } finally {
    await fs.rm(DRAFTS, { recursive: true, force: true });
  }
});

test.describe("a page opening its screen's menu", () => {
  const menu = (page: Page) => page.getByRole('menu', { name: 'Screen', exact: true });

  /** Rest the pointer on the screen, `at` window px in from its corner, and say how a page point maps to the window. */
  async function pointerOnScreen(page: Page, at = 20) {
    const box = await page.locator('.device iframe').first().boundingBox();
    if (!box) throw new Error('no screen');
    const width = await body(page).evaluate(() => window.innerWidth);
    await page.mouse.move(box.x + at, box.y + at);
    return { box, zoom: box.width / width };
  }

  test("isn't opened while the pointer is off the screen, whatever the page says", async ({ page }) => {
    await open(page);
    await page.mouse.move(5, 5);
    await forge(page, { type: 'pointer-over', page: true, selection: false });
    await forge(page, { type: 'context-menu', x: 10, y: 10 });
    await settled(page);
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test("can't put it out of sight, or have a click straight away land on it", async ({ page }) => {
    await open(page);
    await pointerOnScreen(page);
    // The page asks, and a click on the first row comes the moment the menu is there.
    const clicked = page.evaluate(
      () =>
        new Promise<boolean>((done) => {
          const seen = new MutationObserver(() => {
            const row = document.querySelector<HTMLButtonElement>('.context-menu [role="menuitem"]');
            if (!row) return;
            seen.disconnect();
            row.click();
            done(true);
          });
          seen.observe(document.body, { childList: true, subtree: true });
        }),
    );
    await forge(page, { type: 'context-menu', x: -5000, y: 1e9 });
    expect(await clicked).toBe(true);
    await expect(menu(page)).toBeVisible();
    await expect(page.locator('.device')).toHaveCount(1);
    const box = await menu(page).boundingBox();
    if (!box) throw new Error('no menu');
    const window = page.viewportSize() ?? { width: 0, height: 0 };
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(window.width);
    expect(box.y + box.height).toBeLessThanOrEqual(window.height);

    // A moment later a click is someone's choice.
    await page.waitForTimeout(400);
    await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).click();
    await expect(page.locator('.device')).toHaveCount(2);
  });

  test('put under a resting pointer, it takes no keys: Enter, Space, ArrowUp+Enter choose nothing', async ({
    page,
  }) => {
    await open(page);
    // Where its first row, Duplicate, comes up, below the heading that names the screen.
    const first = await pointerOnScreen(page, 20);
    await forge(page, { type: 'context-menu', x: 8 / first.zoom, y: 8 / first.zoom });
    const row = await page.getByRole('menuitem', { name: 'Duplicate', exact: true }).boundingBox();
    if (!row) throw new Error('no row');
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    // The pointer rests there, and then the page opens the menu under it.
    const spot = [row.x + 12, row.y + row.height / 2] as const;
    await page.mouse.move(...spot);
    // A screen opens its menu at most once a second.
    await page.waitForTimeout(1100);
    const { zoom } = first;
    await forge(page, { type: 'context-menu', x: 8 / zoom, y: 8 / zoom });
    await expect(menu(page)).toBeVisible();
    const under = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent,
      spot,
    );
    expect(under).toContain('Duplicate');
    await expect(menu(page)).not.toBeFocused();
    await page.keyboard.press('Enter');
    await page.keyboard.press(' ');
    await page.waitForTimeout(500);
    // From no current row, ArrowUp would wrap to Delete and ArrowDown land on Duplicate.
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(page.locator('.device')).toHaveCount(1);
    await expect(page.locator('.context-menu :focus')).toHaveCount(0);
  });

  test('opened under a resting pointer while someone types in the page, a 2 px move and Enter choose nothing', async ({
    page,
  }) => {
    await open(page);
    await body(page).evaluate(() => {
      const field = document.createElement('textarea');
      field.id = 'typing';
      document.body.prepend(field);
    });
    const field = screen(page, 0).locator('#typing');
    // The page puts its own field in focus, as it may; the person types in it.
    await field.focus();
    await page.keyboard.type('abc');
    const { box, zoom } = await pointerOnScreen(page, 20);
    await forge(page, { type: 'context-menu', x: 8 / zoom, y: 8 / zoom });
    await expect(menu(page)).toBeVisible();
    await page.waitForTimeout(400);
    // A tremor over the row under the pointer, then the Enter meant for the page's field.
    await page.mouse.move(box.x + 22, box.y + 22);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    await page.keyboard.type('def');
    await expect(field).toBeFocused();
    await expect(page.locator('.device')).toHaveCount(1);
    await expect(page.locator('.context-menu :focus')).toHaveCount(0);
    expect(await field.inputValue()).toContain('def');
  });

  test('with Delete put under a resting pointer, clicking there over and over deletes nothing', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Add a screen' }).click();
    await expect(page.locator('.device')).toHaveCount(2);
    // Zoomed to the screen, so the menu fits on it with room below; then let the board come to rest.
    await page.locator('.device-label').first().click();
    await page.keyboard.press('Shift+2');
    await page.waitForTimeout(800);
    const { box, zoom } = await pointerOnScreen(page, 20);
    // Where Delete sits in the menu, from one opened at a known point.
    await forge(page, { type: 'context-menu', x: 0, y: 0 });
    await expect(menu(page)).toBeVisible();
    const top = await menu(page).boundingBox();
    const del = await page.getByRole('menuitem', { name: 'Delete', exact: true }).boundingBox();
    if (!top || !del) throw new Error('no menu');
    const dx = del.x + 20 - top.x;
    const dy = del.y + del.height / 2 - top.y;
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);

    // The page opens it again so Delete is right under where the pointer rests, then asks for clicks there.
    const at = { x: box.x + dx + 10, y: box.y + dy + 10 };
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(1000);
    await forge(page, { type: 'context-menu', x: (at.x - dx - box.x) / zoom, y: (at.y - dy - box.y) / zoom });
    await expect(menu(page)).toBeVisible();
    const under = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('button')?.textContent,
      [at.x, at.y],
    );
    expect(under).toContain('Delete');
    for (let i = 0; i < 8; i++) {
      await page.mouse.click(at.x, at.y);
      await page.waitForTimeout(80);
    }
    await expect(page.locator('.device')).toHaveCount(2);
    await expect(menu(page)).toBeVisible();
    // It says what would count, which changes nothing itself: more clicks, slow or fast, still delete nothing.
    await expect(page.locator('.menu-refused')).toHaveText('Move the pointer, then click');
    for (let i = 0; i < 3; i++) {
      await page.waitForTimeout(400);
      await page.mouse.click(at.x, at.y);
    }
    await expect(page.locator('.device')).toHaveCount(2);

    // Brought in from outside the menu by the person, Delete is theirs to click.
    const shown = await menu(page).boundingBox();
    if (!shown) throw new Error('no menu');
    await page.mouse.move(shown.x + shown.width + 30, at.y);
    await page.mouse.move(at.x, at.y, { steps: 4 });
    await page.mouse.click(at.x, at.y);
    await expect(page.locator('.device')).toHaveCount(1);
  });

  test('a refused click on a menu the page opened leaves the keys in the page field', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Add a screen' }).click();
    await expect(page.locator('.device')).toHaveCount(2);
    // The screen is selected and zoomed to: were the keys to reach the board, Backspace would delete it.
    await page.locator('.device-label').first().click();
    await page.keyboard.press('Shift+2');
    await page.waitForTimeout(800);
    const { box, zoom } = await pointerOnScreen(page, 20);
    await forge(page, { type: 'context-menu', x: 0, y: 0 });
    await expect(menu(page)).toBeVisible();
    const top = await menu(page).boundingBox();
    const del = await page.getByRole('menuitem', { name: 'Delete', exact: true }).boundingBox();
    if (!top || !del) throw new Error('no menu');
    const dx = del.x + 20 - top.x;
    const dy = del.y + del.height / 2 - top.y;
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);

    // The person types in a field of the page.
    await body(page).evaluate(() => {
      const field = document.createElement('textarea');
      field.id = 'typing';
      document.body.prepend(field);
    });
    const field = screen(page, 0).locator('#typing');
    await field.focus();
    await page.keyboard.type('abcdef');
    await expect(field).toHaveValue('abcdef');

    // The page puts Delete under the resting pointer; the person clicks there, which doesn't count, then deletes text.
    const at = { x: box.x + dx + 10, y: box.y + dy + 10 };
    await page.mouse.move(at.x, at.y);
    await page.waitForTimeout(1000);
    await forge(page, { type: 'context-menu', x: (at.x - dx - box.x) / zoom, y: (at.y - dy - box.y) / zoom });
    await expect(menu(page)).toBeVisible();
    await page.waitForTimeout(400);
    await page.mouse.click(at.x, at.y);
    await expect(page.locator('.menu-refused')).toHaveText('Move the pointer, then click');
    for (let i = 0; i < 3; i++) await page.keyboard.press('Backspace');

    await expect(field).toHaveValue('abc');
    await expect(field).toBeFocused();
    await expect(page.locator('.device')).toHaveCount(2);
  });

  test('in Interact, nothing opens while someone types in the page, and their typing stays in it', async ({ page }) => {
    await open(page);
    await page.keyboard.press('i');
    await body(page).evaluate(() => {
      const field = document.createElement('textarea');
      field.id = 'typing';
      document.body.prepend(field);
    });
    const field = screen(page, 0).locator('#typing');
    await field.click();
    await page.keyboard.type('abc');
    await forge(page, { type: 'context-menu', x: 10, y: 10 });
    await forge(page, { type: 'shortcut', action: 'context-menu' });
    await settled(page);
    // The right-click message is refused outright in Interact.
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.keyboard.type('def');
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Enter');
    // ArrowUp took the caret to the start of the line, and Enter broke it there: both went to the field.
    await expect(field).toHaveValue('\nabcdef');
    await expect(page.locator('.device')).toHaveCount(1);
  });

  test('a screen the board pans away from under a still pointer takes no right-click', async ({ page }) => {
    await open(page);
    await pointerOnScreen(page);
    // The board moves far to the side, the pointer staying where it was.
    const before = await page.locator('.device iframe').first().boundingBox();
    await forge(page, { type: 'pan-by', dx: 5000, dy: 0 });
    await expect.poll(async () => (await page.locator('.device iframe').first().boundingBox())?.x).not.toBe(before?.x);
    await page.waitForTimeout(300);
    await forge(page, { type: 'context-menu', x: 10, y: 10 });
    await settled(page);
    await expect(page.getByRole('menu')).toHaveCount(0);
  });

  test('never opens over a note being written, so typing stays typing', async ({ page }) => {
    await open(page);
    await page.keyboard.press('n');
    await page.keyboard.type('abc');
    await pointerOnScreen(page);
    // Long enough that the shell's own keys no longer stop the menu key: only the field having focus does.
    await page.waitForTimeout(5500);
    await forge(page, { type: 'context-menu', x: 10, y: 10 });
    await forge(page, { type: 'shortcut', action: 'context-menu' });
    await settled(page);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await page.keyboard.type('def');
    await page.keyboard.press('Escape');
    await expect(page.locator('.note p')).toHaveText('abcdef');
    await expect(page.locator('.device')).toHaveCount(1);
  });
});
