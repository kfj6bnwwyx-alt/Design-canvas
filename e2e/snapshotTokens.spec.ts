import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { type APIRequestContext, expect, test } from '@playwright/test';

// The design token behind a value, named on a last-seen snapshot while the app is down. A canvas of its own in front of
// a one-page site, which this file serves and stops.

const SITE_PORT = 5286;
const CANVAS = 4684;

const PAGE = `<!doctype html><html><head><title>Tokens</title><style>
:root { --card-pad: 24px; --brand: #1f6feb; --other: #1f6feb; }
.card { padding: var(--card-pad); color: var(--brand); border-radius: var(--card-pad); }
.card.plain { border-radius: 24px; }
</style></head><body><h1 class="card plain">Saved card</h1></body></html>`;

let site: http.Server | null = null;
let canvas: ChildProcess;
let project: string;

function startSite(): Promise<void> {
  site = http.createServer((req, res) => {
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/') return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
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

const listed = async (request: APIRequestContext) =>
  ((await (await request.get('/__canvas/api/snapshots')).json()).snapshots as { page: string }[]).some(
    (s) => s.page === '/',
  );

test.use({ baseURL: `http://localhost:${CANVAS}` });

test.beforeEach(async () => {
  // Not in the system's temporary folder, whose notice would lie over the page.
  const projects = path.resolve('node_modules/.canvas-e2e');
  await fs.mkdir(projects, { recursive: true });
  project = await fs.mkdtemp(path.join(projects, 'snaptokens-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  await startSite();
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE_PORT}`, '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await waitFor(`http://localhost:${CANVAS}/__canvas/`);
});

test.afterEach(async () => {
  canvas?.kill();
  await stopSite();
  await fs.rm(project, { recursive: true, force: true });
});

test('with the app stopped, an element picked on its snapshot names the tokens its values come from', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames: [{ id: 'p0', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  await expect(page.locator('.device > iframe').first().contentFrame().locator('h1')).toHaveText('Saved card');
  await page.mouse.move(5, 450);
  await expect.poll(() => listed(request), { timeout: 60_000 }).toBe(true);

  await stopSite();
  await page.reload();
  const shot = page.locator('.device-snapshot').first();
  await expect(shot).toHaveClass(/is-reading/, { timeout: 30_000 });
  await shot.locator('iframe').contentFrame().locator('h1').click();
  await expect(page.locator('.sel-readonly')).toContainText('Last-seen snapshot');
  const panel = page.locator('.panel');
  await expect(panel.locator('[title*="--card-pad"]').first()).toBeVisible();
  await expect(panel.locator('[title*="--brand"]').first()).toBeVisible();
  // The radius is written as a plain 24px by the rule that wins, so it names no token, though one has that value.
  await expect(panel.locator('[title^="border-radius"]').first()).toBeVisible();
  await expect(panel.locator('[title^="border-radius"][title*="--card-pad"]')).toHaveCount(0);
});
