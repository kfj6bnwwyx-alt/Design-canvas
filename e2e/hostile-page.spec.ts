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
