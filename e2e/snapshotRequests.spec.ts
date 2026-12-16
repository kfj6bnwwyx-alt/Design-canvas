import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

// A page whose own data requests failed (SPEC.md, "Last-seen snapshots") isn't written over its good snapshot, whatever
// its banner says, though the dev server is up; and after the app has been down, a page whose own requests are answered
// again is kept at once, not a minute later. A canvas of its own, in front of a small site this file serves.

// One canvas and site per worker, so `--workers 5 --repeat-each 5` runs the repeats side by side.
const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE_PORT = 5364 + W;
const CANVAS = 4664 + 4 * W;
/** A minute and a little between one snapshot and the next (`EVERY`). */
const INTERVAL = 63_000;

/** Shows what `/api/items` answers, or a banner when it can't; `?api=` is the address its page asks. */
const orders = (api: string, banner: string) => `<!doctype html><html><head><title>Orders</title></head>
<body><h1>Orders</h1><p id="out">loading</p><script>
const out = document.getElementById('out');
const show = (t) => { if (out.textContent !== t) out.textContent = t; };
async function poll() {
  try { const r = await fetch('${api}'); if (!r.ok) throw new Error(String(r.status)); show('Orders: ' + await r.text()); }
  catch { show('${banner}'); }
  setTimeout(poll, 1000);
}
poll();
</script></body></html>`;

let site: http.Server | null = null;
/** What `/api/items` answers: its count, or a server error. */
let items: number | 'error' = 3;
let canvas: ChildProcess;
let project: string;

function startSite(): Promise<void> {
  site = http.createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    const html = { 'content-type': 'text/html' };
    if (pathname === '/') return res.writeHead(200, html).end(orders('/api/items', 'Could not load orders'));
    if (pathname === '/fresh')
      return res.writeHead(200, html).end(orders('/api/broken', 'Could not load fresh orders'));
    if (pathname === '/api/items')
      return items === 'error' ? res.writeHead(500).end('nope') : res.writeHead(200).end(String(items));
    if (pathname === '/api/broken') return res.writeHead(500).end('nope');
    res.writeHead(404).end();
  });
  return new Promise((resolve) => site?.listen(SITE_PORT, '127.0.0.1', resolve));
}

function stopSite(): Promise<void> {
  const s = site;
  site = null;
  if (!s) return Promise.resolve();
  s.closeAllConnections();
  return new Promise((resolve) => s.close(() => resolve()));
}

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
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-snaprequests-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  await startSite();
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE_PORT}`, '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await waitFor(`http://localhost:${CANVAS}/__canvas/`);
});

test.afterAll(async () => {
  canvas?.kill();
  await stopSite();
  await fs.rm(project, { recursive: true, force: true });
});

const listed = async (request: APIRequestContext, page: string) =>
  ((await (await request.get('/__canvas/api/snapshots')).json()).snapshots as { page: string; status?: number }[]).find(
    (s) => s.page === page,
  );

const snapshotTexts = async () => {
  const dir = path.join(project, '.canvas/snapshots');
  const names = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.html'));
  return (await Promise.all(names.map((f) => fs.readFile(path.join(dir, f), 'utf8').catch(() => '')))).join('\n');
};

async function openBoard(page: Page, request: APIRequestContext, path: string) {
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames: [{ id: 'p0', path, device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Orders');
  await page.mouse.move(5, 450);
  return live;
}

test('a page whose requests failed from the start, with no snapshot yet, still gets one, noted as a failed one', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  const live = await openBoard(page, request, '/fresh');
  await expect(live.locator('#out')).toHaveText('Could not load fresh orders');
  await expect.poll(async () => (await listed(request, '/fresh'))?.status, { timeout: 60_000 }).toBe(424);
  expect(await snapshotTexts()).toContain('Could not load fresh orders');
});

test('a page whose API goes down, though the app is up, never replaces its good snapshot with its banner', async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  items = 3;
  const live = await openBoard(page, request, '/');
  await expect.poll(snapshotTexts, { timeout: 60_000, intervals: [1000] }).toContain('Orders: 3');
  const good = Date.now();
  items = 'error';
  await expect(live.locator('#out')).toHaveText('Could not load orders');
  // Past the minute between snapshots, which the banner would be sent in.
  await page.waitForTimeout(good + INTERVAL + 6000 - Date.now());
  expect(await snapshotTexts()).not.toContain('Could not load orders');

  // Loaded again while it still fails: the page is new, but the server keeps what was good.
  await live.locator('body').evaluate(() => location.reload());
  await expect(live.locator('#out')).toHaveText('Could not load orders');
  await page.waitForTimeout(12_000);
  const kept = await snapshotTexts();
  expect(kept).not.toContain('Could not load orders');
  expect(kept).toContain('Orders: 3');
  items = 3;
});

test('after the app has been down, a page whose own requests are answered again is kept at once', async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  items = 5;
  const live = await openBoard(page, request, '/');
  await expect.poll(snapshotTexts, { timeout: 60_000, intervals: [1000] }).toContain('Orders: 5');
  const good = Date.now();
  // The next is due, so what comes next waits only for the page to be still, not for the minute.
  await page.waitForTimeout(good + INTERVAL + 6000 - Date.now());
  await stopSite();
  await expect(page.locator('.device-snapshot').first()).toBeVisible({ timeout: 15_000 });
  // The page shows an error at once, as it does when its server goes, and its request fails.
  await live.locator('#out').evaluate((el) => {
    el.textContent = 'Could not load orders';
  });
  items = 6;
  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 15_000 });
  await expect(live.locator('#out')).toHaveText('Orders: 6', { timeout: 15_000 });
  // Not the minute (`RECOVER`) a page that makes no requests waits: it answers, so it is taken.
  await expect.poll(snapshotTexts, { timeout: 30_000, intervals: [1000] }).toContain('Orders: 6');
  items = 3;
});
