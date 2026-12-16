import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

// Screens left deaf (`is-unheard`, which takes the pointer from a screen) while their pages are alive, once *Keep every
// screen live* is on. A canvas of its own, in front of a small site this file serves. The flow writes the board it needs
// into .canvas/ before it opens it.

const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5372 + W;
const CANVAS = 4672 + 4 * W;
const SCREENS = 12;

/** Tall enough that its screen's fitted height is its own, as the page in resting.spec.ts. */
const PAGE = `<!doctype html><html><head><title>Fifty</title><style>body{margin:0}h1{font-size:20px;margin:0}.tall{height:1000px}</style></head>
<body><h1 class="title">Fifty screens</h1><p id="note">One page, shown fifty times.</p><div class="tall"></div></body></html>`;

let site: http.Server;
let canvas: ChildProcess;
let project: string;
const boardFile = () => path.join(project, '.canvas', 'board.json');
const frameId = (i: number) => `f_many${i}`;

const board = (shift: number, device: string, n = SCREENS) => ({
  version: 2,
  frames: Array.from({ length: n }, (_, i) => ({
    id: frameId(i),
    path: '/',
    device,
    x: (i % 8) * 450 + shift,
    y: Math.floor(i / 8) * 900,
  })),
  notes: [],
  connectors: [],
});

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
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-many-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  await fs.mkdir(path.join(project, '.canvas'));
  await fs.writeFile(boardFile(), JSON.stringify(board(0, 'Mobile')));
  site = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(PAGE);
  });
  await new Promise<void>((resolve) => site.listen(SITE, '127.0.0.1', resolve));
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE}`, '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await waitFor(`http://localhost:${CANVAS}/__canvas/`);
});

test.afterAll(async () => {
  // Gone before the next run starts on the same ports, or it would be talking to the one still shutting down.
  if (canvas) {
    const exited = new Promise((done) => canvas.once('exit', done));
    canvas.kill();
    await exited;
  }
  site?.closeAllConnections();
  await new Promise((done) => (site ? site.close(done) : done(undefined)));
  await fs.rm(project, { recursive: true, force: true });
});

const unheard = (p: Page) => p.locator('.device iframe.is-unheard');

const snapshotPages = async (p: Page) =>
  [
    ...new Set(
      ((await (await p.request.get('/__canvas/api/snapshots')).json()).snapshots as { page: string }[]).map(
        (s) => s.page,
      ),
    ),
  ].sort();

/** After two frames, so what a change just asked the board to render has been drawn. */
const drawn = (p: Page) =>
  p.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));

/** The project's board replaced on disk, and the canvas having noticed, so a tab opened next gets this one. */
async function writeBoard(page: Page, shift: number, n: number): Promise<void> {
  await fs.writeFile(boardFile(), JSON.stringify({ ...board(shift, 'Mobile', n), savedBy: 'another-tab' }));
  await expect
    .poll(async () => {
      const saved = (await (await page.request.get('/__canvas/api/board/saved')).json()) as {
        frames?: { x: number }[];
      } | null;
      return `${saved?.frames?.length}@${saved?.frames?.[0]?.x}`;
    })
    .toBe(`${n}@${shift}`);
}

test('screens kept live are not left deaf when the board is replaced from outside', async ({ page }) => {
  await writeBoard(page, 0, SCREENS);
  // Snapshots of the pages are taken while screens may rest; that is what makes a screen able to rest at all.
  await page.goto('/__canvas/?rest-after=2000');
  await expect(page.locator('.device iframe').first()).toBeAttached();
  await page.mouse.move(5, 450);
  await expect.poll(() => snapshotPages(page), { timeout: 60_000 }).toEqual(['/']);
  // Then every screen is kept live: all of them come back, and none may rest from here on.
  await page.getByRole('button', { name: 'Show or hide' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Keep every screen live' }).click();
  await expect(page.locator('.device > iframe')).toHaveCount(SCREENS, { timeout: 60_000 });
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 60_000 });
  await expect(unheard(page)).toHaveCount(0, { timeout: 20_000 });
  await page.mouse.move(5, 450);
  const first = page.locator(`[data-canvas-item="frame:${frameId(0)}"]`);
  const before = await first.boundingBox();
  await writeBoard(page, 300, SCREENS);
  await expect.poll(async () => (await first.boundingBox())?.x).not.toBe(before?.x);
  await drawn(page);
  // Every page is alive, so every screen is heard.
  await expect(unheard(page)).toHaveCount(0);
});
