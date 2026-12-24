import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

// Resting screens whose snapshots are of old code (SPEC.md, "Last-seen snapshots"): when the dev server reloads a live
// screen's page, the resting screens whose snapshots are older are woken, two at a time, take a new snapshot and rest
// again; not while the board is being dragged or panned. A canvas of its own, in front of a site this file serves, with
// a board of ten screens: six of one page, which stay live, and four of pages of their own, which rest.

// One canvas and site per worker, so `--workers 5 --repeat-each 5` runs the repeats side by side.
const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5344 + W;
const CANVAS = 4644 + 4 * W;
const SCREENS = 10;
const LIVE = 6;
const REST_AFTER = 2000;
/** How long the code must be still, in place of the 15 s a person's board waits. */
const CODE_STILL = 3000;

/** As Vite serves a page: its client, a module they share and one of the page's own. */
const modules = (own: string) =>
  ['@vite/client', 'src/main.js', `src/${own}.js`].map((m) => `<script type="module" src="/${m}"></script>`).join('');

const body = (title: string, own = 'home') =>
  `<!doctype html><html><head>${modules(own)}<title>${title}</title><style>body{margin:0}h1{font-size:20px;margin:0}.tall{height:1000px}</style></head>
<body><h1 class="title">${title}</h1><div class="tall"></div></body></html>`;

let site: http.Server;
let canvas: ChildProcess;
let project: string;
/** A package beside the project, linked into it as a workspace's are. */
let beside: string;
/** What the site's pages say, changed as the app's code is. */
let version = 1;
/** How long a page of its own takes to answer, so loads overlap if they are let. */
let slow = 0;
/** The loads of those pages, and the most at once, since `watching` was set. */
const asked: { page: string; at: number }[] = [];
let inFlight = 0;
let mostInFlight = 0;

const id = (i: number) => `f_refresh${i}`;
const device = (p: Page, i: number) => p.locator(`[data-canvas-item="frame:${id(i)}"]`);
const live = (p: Page, i: number) => device(p, i).locator('> iframe');
const snapshot = (p: Page, i: number) => device(p, i).locator('.device-snapshot');
const resting = (p: Page) => p.locator('.device.is-resting');

async function waitFor(url: string): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(url).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} never came up`);
}

test.describe.configure({ mode: 'serial' });
test.use({ baseURL: `http://localhost:${CANVAS}` });

test.beforeAll(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-refresh-'));
  await fs.writeFile(path.join(project, 'package.json'), '{ "dependencies": { "@beside/ui": "workspace:*" } }');
  // A plain Vite app, whose pages load each module by itself.
  await fs.writeFile(path.join(project, 'vite.config.js'), '');
  await fs.writeFile(path.join(project, 'index.html'), '<script type="module" src="/src/main.js"></script>');
  beside = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-beside-')));
  await fs.mkdir(path.join(project, 'node_modules', '@beside'), { recursive: true });
  await fs.symlink(beside, path.join(project, 'node_modules', '@beside', 'ui'));
  await fs.mkdir(path.join(project, '.canvas'));
  const frames = Array.from({ length: SCREENS }, (_, i) => ({
    id: id(i),
    path: i < LIVE ? '/' : `/p${i}`,
    device: 'Mobile',
    x: (i % 3) * 500,
    y: Math.floor(i / 3) * 1100,
  }));
  await fs.writeFile(
    path.join(project, '.canvas', 'board.json'),
    JSON.stringify({ version: 2, frames, notes: [], connectors: [] }),
  );
  site = http.createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    const html = { 'content-type': 'text/html; charset=utf-8' };
    if (pathname === '/') return res.writeHead(200, html).end(body('Live page'));
    if (/^\/(src|@vite)\//.test(pathname))
      return res.writeHead(200, { 'content-type': 'text/javascript' }).end('export {};');
    const n = /^\/p(\d)$/.exec(pathname)?.[1];
    if (!n) return res.writeHead(404).end();
    asked.push({ page: pathname, at: Date.now() });
    mostInFlight = Math.max(mostInFlight, ++inFlight);
    setTimeout(() => {
      inFlight--;
      res.writeHead(200, html).end(body(`Page ${n} version ${version}`, `p${n}`));
    }, slow);
  });
  await new Promise<void>((resolve) => site.listen(SITE, '127.0.0.1', resolve));
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE}`, '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await waitFor(`http://localhost:${CANVAS}/__canvas/`);
});

test.afterAll(async () => {
  canvas?.kill();
  site?.closeAllConnections();
  site?.close();
  await fs.rm(project, { recursive: true, force: true });
  await fs.rm(beside, { recursive: true, force: true });
});

const snapshotPages = async (p: Page) =>
  [
    ...new Set(
      ((await (await p.request.get('/__canvas/api/snapshots')).json()).snapshots as { page: string }[]).map(
        (s) => s.page,
      ),
    ),
  ].sort();

/** The board, open, the screens beyond the six live ones at rest, each standing as a snapshot of its page. */
async function openBoard(p: Page) {
  await p.goto(`/__canvas/?rest-after=${REST_AFTER}&code-still=${CODE_STILL}`);
  await expect(live(p, 0)).toHaveCount(1);
  await p.mouse.move(5, 450);
  await expect.poll(() => snapshotPages(p), { timeout: 30_000 }).toEqual(['/', '/p6', '/p7', '/p8', '/p9']);
  await expect(resting(p)).toHaveCount(SCREENS - LIVE, { timeout: 30_000 });
}

/** What the dev server does when code changes: a live page is loaded again, with nobody having used the screen. */
const reloadLive = (p: Page) =>
  live(p, 0)
    .contentFrame()
    .locator('body')
    .evaluate(() => location.reload());

const sawChange = async (p: Page, v: number) => {
  for (let i = LIVE; i < SCREENS; i++) {
    await expect(snapshot(p, i).locator('iframe').contentFrame().locator('h1')).toHaveText(`Page ${i} version ${v}`, {
      timeout: 60_000,
    });
  }
};

test('when the dev server reloads a live screen, resting screens of old code take a new snapshot, two at a time, and rest again', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openBoard(page);
  await expect(snapshot(page, 6).locator('iframe').contentFrame().locator('h1')).toHaveText('Page 6 version 1');
  version = 2;
  slow = 1500;
  asked.length = 0;
  mostInFlight = 0;
  await reloadLive(page);

  await sawChange(page, 2);
  // Back to rest, each standing as the new snapshot, and never more than two of their pages loading together.
  await expect(resting(page)).toHaveCount(SCREENS - LIVE, { timeout: 60_000 });
  expect(asked.length).toBeGreaterThanOrEqual(SCREENS - LIVE);
  expect(mostInFlight).toBeLessThanOrEqual(2);
  slow = 0;
});

test('nothing is woken while the board is being dragged, and it follows once the pointer is up', async ({ page }) => {
  test.setTimeout(150_000);
  await openBoard(page);
  version = 3;
  asked.length = 0;
  // A button held on the board's empty ground is a drag or a pan.
  await page.mouse.move(5, 450);
  await page.mouse.down();
  const held = Date.now();
  await reloadLive(page);
  // Two looks of the board's (every 2 s) pass with the button down: no page of the resting screens is asked for.
  await page.waitForTimeout(4500);
  expect(asked).toEqual([]);
  await page.mouse.up();
  await sawChange(page, 3);
  expect(asked.length).toBeGreaterThan(0);
  expect(Math.min(...asked.map((a) => a.at))).toBeGreaterThan(held + 4000);
});

test('with every screen of the changed pages resting and no page reloaded, a change to the source is seen', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openBoard(page);
  await fs.mkdir(path.join(project, 'src'), { recursive: true });
  version = 4;
  asked.length = 0;
  mostInFlight = 0;
  slow = 1500;
  const changed = Date.now();
  await fs.writeFile(path.join(project, 'src', 'page.css'), 'h1 { color: red }');
  await sawChange(page, 4);
  await expect(resting(page)).toHaveCount(SCREENS - LIVE, { timeout: 60_000 });
  expect(mostInFlight).toBeLessThanOrEqual(2);
  // Not before the code had been still for a while.
  expect(Math.min(...asked.map((a) => a.at))).toBeGreaterThanOrEqual(changed + CODE_STILL);
  slow = 0;
});

test('a change to a module only one resting page loaded has that page taken again, and no other', async ({ page }) => {
  test.setTimeout(150_000);
  await openBoard(page);
  await fs.mkdir(path.join(project, 'src'), { recursive: true });
  version = 5;
  asked.length = 0;
  await fs.writeFile(path.join(project, 'src', 'p7.js'), 'export const a = 5;');
  await expect(snapshot(page, 7).locator('iframe').contentFrame().locator('h1')).toHaveText('Page 7 version 5', {
    timeout: 60_000,
  });
  await expect(resting(page)).toHaveCount(SCREENS - LIVE, { timeout: 60_000 });
  // The board looks every two seconds: the others would have been woken with it, or in the looks since.
  await page.waitForTimeout(6000);
  expect([...new Set(asked.map((a) => a.page))]).toEqual(['/p7']);

  // One every page loaded is seen in all of them.
  version = 6;
  await fs.writeFile(path.join(project, 'src', 'main.js'), 'export const b = 6;');
  await sawChange(page, 6);
});

test('a change in a package linked from beside the project is seen', async ({ page }) => {
  test.setTimeout(150_000);
  await openBoard(page);
  version = 7;
  await fs.writeFile(path.join(beside, 'Button.tsx'), 'export const Button = 7;');
  await sawChange(page, 7);
  await expect(resting(page)).toHaveCount(SCREENS - LIVE, { timeout: 60_000 });
});
