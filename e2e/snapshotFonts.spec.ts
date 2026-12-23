import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

// A last-seen snapshot in a browser that refuses every request from a page with an opaque origin: the web fonts the page
// uses (its own, one reached by `@import` and one by `<link>` from another site that allows CORS, as Google Fonts does)
// and its CSS background images are carried in the snapshot, so nothing is asked for and the text is still in the face.
// A face the page never used is left out.

// One canvas and two sites per worker, so `--workers 5 --repeat-each 5` runs the repeats side by side.
const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE_PORT = 5334 + 2 * W;
const CDN_PORT = SITE_PORT + 1;
const CANVAS = 4634 + 4 * W;
const DRAFTS = `http://localhost:${CANVAS + 2}`;

/** A 672-byte TrueType font whose letters are not the browser's: "AAA" is another width in it. */
const FONT_FILE = 'fixtures/tailwind-html/fixture-font.ttf';
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const PAGE = `<!doctype html><html><head><title>Fonts</title>
<style>
@import url('http://localhost:${CDN_PORT}/imported.css');
@font-face { font-family: 'Own Face'; src: url('/f/own.ttf') format('truetype'); }
@font-face { font-family: 'Never Used'; src: url('/f/never.ttf') format('truetype'); }
.t { font-size: 48px; display: inline-block; }
#own { font-family: 'Own Face', monospace; }
#imp { font-family: 'Imported Face', monospace; }
#lnk { font-family: 'Linked Face', monospace; }
#ref { font-family: monospace; }
.hero { width: 40px; height: 40px; margin: 8px; background: url('/bg/hero.png') center / cover; }
.hero::before { content: ''; display: block; width: 10px; height: 10px; background-image: url('/bg/hero.png'); }
#pics { display: flex; gap: 24px; margin: 24px; }
#pics > * { width: 80px; height: 80px; }
#mask { background: seagreen; mask: url('/bg/mask.svg') center / contain no-repeat; }
#border { box-sizing: border-box; border: 16px solid transparent; border-image: url('/bg/border.svg') 10 / 16px round; }
#list { list-style-image: url('/bg/dot.svg'); font-size: 24px; }
#badge::before { content: url('/bg/badge.svg'); }
</style>
<link rel="stylesheet" href="http://localhost:${CDN_PORT}/linked.css"></head>
<body><h1>Fonts and backgrounds</h1>
<span id="own" class="t">AAA</span> <span id="imp" class="t">AAA</span> <span id="lnk" class="t">AAA</span>
<span id="ref" class="t">AAA</span>
<div id="hero" class="hero"></div><div id="inline" class="hero" style="background: url(/bg/hero.png)"></div>
<div id="pics"><div id="mask"></div><div id="border"></div><ul id="list"><li>One</li></ul><div id="badge"></div></div>
</body></html>`;

const face = (family: string) =>
  `@font-face { font-family: '${family}'; src: url('http://localhost:${CDN_PORT}/f/${family.split(' ')[0].toLowerCase()}.ttf') format('truetype'); }`;

/** A star, in place of each picture a stylesheet shows other than as a background. */
const STAR = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30" viewBox="0 0 30 30"><path fill="crimson" d="M15 1l4 9 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1z"/></svg>`;

const sites: http.Server[] = [];
let canvas: ChildProcess;
let project: string;

function serve(port: number, handler: http.RequestListener): Promise<void> {
  const server = http.createServer(handler);
  sites.push(server);
  return new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
}

async function startSites(): Promise<void> {
  const font = await fs.readFile(FONT_FILE);
  await serve(SITE_PORT, (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    if (pathname === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
    if (pathname.startsWith('/f/')) return res.writeHead(200, { 'content-type': 'font/ttf' }).end(font);
    if (pathname.endsWith('.svg')) return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end(STAR);
    if (pathname === '/bg/hero.png') return res.writeHead(200, { 'content-type': 'image/png' }).end(PIXEL);
    res.writeHead(404).end();
  });
  await serve(CDN_PORT, (req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    const cors = { 'access-control-allow-origin': '*' };
    if (pathname === '/imported.css')
      return res.writeHead(200, { ...cors, 'content-type': 'text/css' }).end(face('Imported Face'));
    if (pathname === '/linked.css')
      return res.writeHead(200, { ...cors, 'content-type': 'text/css' }).end(face('Linked Face'));
    if (pathname.startsWith('/f/')) return res.writeHead(200, { ...cors, 'content-type': 'font/ttf' }).end(font);
    res.writeHead(404).end();
  });
}

async function stopSites(): Promise<void> {
  await Promise.all(
    sites.splice(0).map((s) => {
      s.closeAllConnections();
      return new Promise<void>((resolve) => s.close(() => resolve()));
    }),
  );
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

/** The browser of someone whose snapshots are refused every request: only the snapshot page itself is let through. */
async function refuseSnapshotRequests(page: Page): Promise<string[]> {
  const refused: string[] = [];
  const snapshots = `${DRAFTS}/__canvas-snapshot/`;
  await page.route('**/*', (route) => {
    const asked = route.request();
    if (!asked.frame().url().startsWith(snapshots) || asked.url().startsWith(snapshots)) return route.continue();
    refused.push(asked.url());
    return route.abort('blockedbyclient');
  });
  return refused;
}

const listed = async (request: APIRequestContext) =>
  ((await (await request.get('/__canvas/api/snapshots')).json()).snapshots as { id: string; page: string }[]).find(
    (s) => s.page === '/',
  );

test.describe.configure({ mode: 'serial' });
test.use({ baseURL: `http://localhost:${CANVAS}` });

test.beforeAll(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-snapfonts-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  await startSites();
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE_PORT}`, '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await waitFor(`http://localhost:${CANVAS}/__canvas/`);
});

test.afterAll(async () => {
  canvas?.kill();
  await stopSites();
  await fs.rm(project, { recursive: true, force: true });
});

/** The width of each of the page's words: in a face, or in the browser's own. */
const widths = (frame: ReturnType<ReturnType<Page['locator']>['contentFrame']>) =>
  frame
    .locator('.t')
    .evaluateAll((els) => Object.fromEntries(els.map((el) => [el.id, el.getBoundingClientRect().width])));

test('a snapshot carries the fonts a page uses and its CSS pictures, where it may ask for nothing', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const refused = await refuseSnapshotRequests(page);
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames: [{ id: 'p0', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Fonts and backgrounds');
  await expect.poll(async () => (await widths(live)).lnk !== (await widths(live)).ref, { timeout: 15_000 }).toBe(true);
  const inFace = await widths(live);
  expect(inFace.own).not.toBe(inFace.ref);
  await page.mouse.move(5, 450);
  await expect.poll(async () => !!(await listed(request)), { timeout: 60_000, intervals: [1000] }).toBe(true);
  const taken = await listed(request);
  const html = await fs.readFile(path.join(project, '.canvas/snapshots', `${taken?.id}.html`), 'utf8');
  // The three faces in use are in it as data, the one never used is not, and nothing is left to ask for.
  expect(html.match(/font-family:"?(Own|Imported|Linked) Face/g)).toHaveLength(3);
  expect(html.match(/src:url\("data:font\//g)).toHaveLength(3);
  expect(html).not.toMatch(/Never Used|\.ttf|@import|imported\.css|linked\.css|hero\.png|\/bg\//);
  expect(Buffer.byteLength(html)).toBeLessThan(4_000_000);

  await stopSites();
  await page.reload();
  const shot = page.locator('.device-snapshot').first();
  await expect(shot).toBeVisible({ timeout: 30_000 });
  const frame = shot.locator('iframe').contentFrame();
  await expect(frame.locator('h1')).toHaveText('Fonts and backgrounds');
  // Not proof that a face loaded, but its words are the width they were in it and not the browser's own.
  await expect.poll(async () => await widths(frame), { timeout: 20_000 }).toEqual(inFace);
  const backgrounds = await frame
    .locator('.hero')
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundImage));
  expect(backgrounds).toHaveLength(2);
  for (const image of backgrounds) expect(image).toContain('data:image/png');
  const pseudo = await frame.locator('#hero').evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
  expect(pseudo).toContain('data:image/png');
  // Its mask, border, list and content pictures too, each in its place and each as data.
  const pictures = await frame.locator('#pics').evaluate((pics) => {
    const of = (id: string, prop: string, pseudo?: string) =>
      getComputedStyle(pics.querySelector(id) as Element, pseudo).getPropertyValue(prop);
    return [
      of('#mask', 'mask-image'),
      of('#border', 'border-image-source'),
      of('#list', 'list-style-image'),
      of('#badge', 'content', '::before'),
    ];
  });
  for (const image of pictures) expect(image).toContain('data:image/svg+xml');
  // The badge takes the room its picture has, which one that didn't come would not.
  expect(await frame.locator('#badge').evaluate((el) => el.scrollHeight)).toBeGreaterThanOrEqual(30);
  if (process.env.CANVAS_SHOTS)
    await page.screenshot({ path: path.join(process.env.CANVAS_SHOTS, 'css-pictures.png') });
  expect(refused.filter((u) => /\.(ttf|woff2?|png|svg|css)(\?|$)/.test(u))).toEqual([]);
});
