import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { privateBlock, SAID } from '../src/inspector/testPrivateBlock.ts';
import { type APIRequestContext, expect, test } from './test.ts';

// What a page marks private (`data-canvas-private`, and the marks session recorders use) stays out of its last-seen
// snapshot: its text is blocks of the same length, its picture and background are left out, its size is kept. A canvas
// of its own in front of a small site this file serves and stops.

// One canvas and site per worker, so `--workers 5 --repeat-each 5` runs the repeats side by side.
const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE_PORT = 5354 + W;
const CANVAS = 4654 + 4 * W;

const SECRET = 'Jane Doe owes $120.50';
const LOGO = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const PAGE = `<!doctype html><html><head><title>Private</title><style>
.card { width: 260px; padding: 8px; font: 16px monospace; border: 1px solid #999; }
.photo { width: 80px; height: 60px; background: url('/bg/photo.png') center / cover; }
</style></head><body><h1>Account overview</h1>
<p id="open">Open balance: $4.00</p>
<div id="card" class="card" data-canvas-private title="${SECRET}">
  <span id="who">${SECRET}</span>
  <img id="face" src="/face.png" alt="Portrait of Jane Doe" width="40" height="40">
  <div id="photo" class="photo"></div>
</div>
<div id="rec" class="ph-no-capture">Card ending 4242</div>
</body></html>`;
/** A page nothing is marked on: what to leave out of it is in the project's `.canvas/private.json`. */
const UNMARKED = `<!doctype html><html><head><title>Team</title></head><body><h1>Team</h1>
<p>Open to all</p><div id="lead" class="who"><b>${SECRET}</b> <img src="/face.png" alt="Portrait of Jane Doe" width="40" height="40"></div>
<p id="later">Phone 555-0100</p></body></html>`;

/** A person's name in every place markup has for one, under a mark, in a component's own tree and beside what is marked. */
const RECORD = `<!doctype html><html><head><title>Jane Okafor, customer</title><meta name="csrf-token" content="T0K3N"></head>
<body data-session-token="T0K3N"><h1>Customer</h1><p id="plain">Active since May</p>${privateBlock()}
<form><input type="hidden" name="csrf" value="T0K3N"><a href="/reset?token=T0K3N" aria-labelledby="jane-okafor">Reset</a></form>
<section data-canvas-private><x-inner></x-inner></section><x-card></x-card><script>
document.querySelector('x-inner').attachShadow({ mode: 'open' }).innerHTML = '<style>b { color: red }</style><b title="Jane">Jane</b>';
document.querySelector('x-card').attachShadow({ mode: 'open' }).innerHTML = '<p class="fs-mask" title="Jane" id="jane">Jane</p>';
</script></body></html>`;

let site: http.Server | null = null;
let canvas: ChildProcess;
let project: string;
/** What was asked for by a script's `fetch`, as a picture for a snapshot is, not by the page showing it. */
let fetched: string[] = [];

function startSite(): Promise<void> {
  site = http.createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://x');
    if (req.headers['sec-fetch-dest'] === 'empty') fetched.push(pathname);
    if (pathname === '/team') return res.writeHead(200, { 'content-type': 'text/html' }).end(UNMARKED);
    if (pathname === '/record') return res.writeHead(200, { 'content-type': 'text/html' }).end(RECORD);
    if (pathname === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
    if (pathname === '/face.png' || pathname === '/bg/photo.png')
      return res.writeHead(200, { 'content-type': 'image/png' }).end(LOGO);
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

const listed = async (request: APIRequestContext, page = '/') =>
  ((await (await request.get('/__canvas/api/snapshots')).json()).snapshots as { id: string; page: string }[]).find(
    (s) => s.page === page,
  );

test.use({ baseURL: `http://localhost:${CANVAS}` });

test.beforeAll(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-snapprivate-'));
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

test('what a page marks private is blocks in its snapshot, with its picture and background left out and its size kept', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames: [{ id: 'p0', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  const liveFrame = page.locator('.device > iframe').first().contentFrame();
  await expect(liveFrame.locator('h1')).toHaveText('Account overview');
  const size = async (frame: typeof liveFrame, selector: string) =>
    frame.locator(selector).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { width: Math.round(r.width), height: Math.round(r.height) };
    });
  const card = await size(liveFrame, '.card');
  const face = await size(liveFrame, '.card img');
  await page.mouse.move(5, 450);
  await expect.poll(async () => !!(await listed(request)), { timeout: 60_000, intervals: [1000] }).toBe(true);
  const taken = await listed(request);
  const html = await fs.readFile(path.join(project, '.canvas/snapshots', `${taken?.id}.html`), 'utf8');
  // Nothing of what is marked is in the file, and the rest of the page is.
  // (The page's own stylesheet still names its background's address, as it does for any element; what is asked
  // is that nothing of it is carried, and the computed background below is none.)
  expect(html).not.toMatch(/Jane|Doe|120\.50|Portrait|4242|face\.png|data:image/);
  expect(html).toContain('Open balance: $4.00');

  await stopSite();
  await page.reload();
  const shot = page.locator('.device-snapshot').first();
  await expect(shot).toBeVisible({ timeout: 30_000 });
  const frame = shot.locator('iframe').contentFrame();
  await expect(frame.locator('h1')).toHaveText('Account overview');
  await expect(frame.locator('.card span')).toHaveText(SECRET.replace(/\S/g, '█'));
  await expect(frame.locator('.ph-no-capture')).toHaveText('████ ██████ ████');
  expect(await size(frame, '.card')).toEqual(card);
  expect(await size(frame, '.card img')).toEqual(face);
  expect(await frame.locator('.photo').evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
  // What finds nothing and lays nothing out is gone, not written in blocks: a name's length says something too.
  expect(await frame.locator('.card').getAttribute('title')).toBeNull();
  expect(await frame.locator('.card').getAttribute('id')).toBeNull();
});

test('a name is in no attribute, style, title, option or component of a marked block’s snapshot', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  if (!site) await startSite();
  await request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'r0', path: '/record', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(page.locator('.device > iframe').first().contentFrame().locator('h1')).toHaveText('Customer');
  await page.mouse.move(5, 450);
  await expect
    .poll(async () => !!(await listed(request, '/record')), { timeout: 60_000, intervals: [1000] })
    .toBe(true);
  const taken = await listed(request, '/record');
  const html = await fs.readFile(path.join(project, '.canvas/snapshots', `${taken?.id}.html`), 'utf8');
  expect(html).not.toMatch(SAID);
  expect(html).toContain('Active since May');
  expect(html).toContain('data-canvas-masked');
  // A component in a marked block is written with its own tree, as blocks: the page is kept, not refused for it.
  expect(html).toMatch(/<section data-canvas-masked[^>]*><x-inner><template shadowrootmode="open"><b>████<\/b>/);
});

test('what the project names in .canvas/private.json is blocks too, on a page nothing is marked on, and a page kept before is dropped', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  if (!site) await startSite();
  fetched = [];
  const setting = path.join(project, '.canvas/private.json');
  await fs.mkdir(path.dirname(setting), { recursive: true });
  await fs.writeFile(setting, JSON.stringify({ selectors: ['.who'] }));
  await request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 't0', path: '/team', device: 'Laptop', x: 0, y: 0 }],
      notes: [],
      connectors: [],
    },
  });
  await page.goto('/__canvas/');
  await expect(page.locator('.device > iframe').first().contentFrame().locator('h1')).toHaveText('Team');
  await page.mouse.move(5, 450);
  const markup = async () => {
    const taken = await listed(request, '/team');
    return taken ? fs.readFile(path.join(project, '.canvas/snapshots', `${taken.id}.html`), 'utf8') : '';
  };
  await expect.poll(markup, { timeout: 60_000, intervals: [1000] }).toContain('Open to all');
  const html = await markup();
  expect(html).not.toMatch(/Jane|Doe|120\.50|Portrait|face\.png|data:image/);
  expect(html).toContain('████ ███ ████ ███████');
  expect(html).toContain('555-0100');
  // Its picture was only ever asked for by the page showing it.
  expect(fetched).not.toContain('/face.png');

  // Another named while the screen is open: the page kept without leaving it out is gone, and one without it comes.
  await fs.writeFile(setting, JSON.stringify({ selectors: ['.who', '#later'] }));
  await expect.poll(async () => (await markup()).includes('█████ ████████'), { timeout: 60_000 }).toBe(true);
  expect(await markup()).not.toMatch(/555-0100|Jane/);

  // One that can't be read is said, and keeps what there is.
  await fs.writeFile(setting, '{ "selectors": [');
  await expect(page.getByText(/private\.json isn’t JSON, so no last-seen pages are kept/)).toBeVisible();
  if (process.env.CANVAS_SHOTS)
    await page.screenshot({ path: path.join(process.env.CANVAS_SHOTS, 'private-setting-problem.png') });
  await fs.rm(setting);
  await expect(page.getByText(/private\.json isn’t JSON/)).toHaveCount(0);

  await stopSite();
  await page.reload();
  const shot = page.locator('.device-snapshot').first();
  await expect(shot).toBeVisible({ timeout: 30_000 });
  await expect(shot.locator('iframe').contentFrame().locator('p').last()).toHaveText('█████ ████████');
  if (process.env.CANVAS_SHOTS)
    await page.screenshot({ path: path.join(process.env.CANVAS_SHOTS, 'private-setting.png') });
});
