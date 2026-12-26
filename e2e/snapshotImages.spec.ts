import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';

// A last-seen snapshot in a browser that refuses every request from a page with an opaque origin
// (net::ERR_BLOCKED_BY_CLIENT; a snapshot is sandboxed, so its origin is "null"): its pictures are carried in the page,
// each drawn smaller where it's too big, and its inspector is in the page too, so nothing is asked for. A canvas of its
// own in front of a small site of 22 large pictures, which this file serves and stops.

const SITE_PORT = 5284;
const CANVAS = 4584;
const DRAFTS = `http://localhost:${CANVAS + 2}`;
const PICTURES = 22;
/** Each picture is noise this many pixels square: a PNG of about 480 KB, more than a snapshot keeps as it is. */
const SIDE = 400;

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Buffer) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const out = Buffer.concat([Buffer.alloc(4), Buffer.from(type), data, Buffer.alloc(4)]);
  out.writeUInt32BE(data.length, 0);
  out.writeUInt32BE(crc32(out.subarray(4, out.length - 4)), out.length - 4);
  return out;
};

/** A PNG of noise, which no encoder makes small: different for each `n`, and made here, not kept in the repo. */
function noisePng(n: number): Buffer {
  const head = Buffer.alloc(13);
  head.writeUInt32BE(SIDE, 0);
  head.writeUInt32BE(SIDE, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const row = SIDE * 3 + 1;
  const raw = Buffer.alloc(row * SIDE);
  let seed = 0x9e3779b9 ^ (n * 7919);
  for (let i = 0; i < raw.length; i++) {
    seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x1b873593;
    raw[i] = i % row === 0 ? 0 : (seed >>> 16) & 0xff;
  }
  const png = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head)];
  png.push(chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(png);
}

const pictures = Array.from({ length: PICTURES }, (_, i) => noisePng(i));

/** Some pictures with a `srcset`, one in a `<picture>` whose source is the one shown and would win over a copy, and the rest plain and lazy. */
const tags = pictures
  .map((_, i) => {
    const size = 'width="120" height="120"';
    if (i === 1) return `<img id="p${i}" src="/p${i}.png" srcset="/p${i}.png 1x, /p${i}.png 2x" ${size}>`;
    if (i === 2)
      return `<picture><source srcset="/p${i}.png" type="image/png"><img id="p${i}" src="/not-this.png" ${size}></picture>`;
    return `<img id="p${i}" src="/p${i}.png" loading="lazy" ${size}>`;
  })
  .join('\n');
/** Two pictures only, so that each has room to be drawn at any size the board asks for. */
const FEW = `<!doctype html><html><head><title>Few</title></head><body><h1>Two large pictures</h1>
<img src="/p0.png" width="120" height="120"><img src="/p3.png" width="120" height="120">
<div style="height:1000px"></div></body></html>`;
/** What `/few` serves: a flow changes it, and puts it back. */
let few = FEW;

const PAGE = `<!doctype html><html><head><title>Pictures</title><style>img { margin: 4px; }</style></head>
<body><h1>Many large pictures</h1><div>${tags}</div></body></html>`;

let site: http.Server | null = null;
let canvas: ChildProcess;
let project: string;

function startSite(): Promise<void> {
  site = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname;
    const n = /^\/p(\d+)\.png$/.exec(pathname)?.[1];
    if (pathname === '/') return res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE);
    if (pathname === '/few') return res.writeHead(200, { 'content-type': 'text/html' }).end(few);
    if (n && pictures[Number(n)]) return res.writeHead(200, { 'content-type': 'image/png' }).end(pictures[Number(n)]);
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

const listed = async (request: APIRequestContext, page = '/') =>
  (
    (await (await request.get('/__canvas/api/snapshots')).json()).snapshots as {
      id: string;
      page: string;
      takenAt: number;
    }[]
  ).find((s) => s.page === page);

test.describe.configure({ mode: 'serial' });
// A screen of two pixels to the point, as most laptops have: pictures are drawn for it.
test.use({ baseURL: `http://localhost:${CANVAS}`, deviceScaleFactor: 2 });

test.beforeAll(async () => {
  // Not in the system's temporary folder, whose notice would lie over the page these flows click in.
  const projects = path.resolve('node_modules/.canvas-e2e');
  await fs.mkdir(projects, { recursive: true });
  project = await fs.mkdtemp(path.join(projects, 'snapimages-'));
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

test('a snapshot of a page of large pictures carries all of them, drawn smaller, where it may ask for nothing', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  const refused = await refuseSnapshotRequests(page);
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames: [{ id: 'p0', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  await expect(page.locator('.device > iframe').first().contentFrame().locator('h1')).toHaveText('Many large pictures');
  await page.mouse.move(5, 450);
  await expect.poll(async () => !!(await listed(request)), { timeout: 120_000, intervals: [1000] }).toBe(true);
  const taken = await listed(request);
  const html = await fs.readFile(path.join(project, '.canvas/snapshots', `${taken?.id}.html`), 'utf8');
  // Every picture was written into the page as data, none left as a link, and the page is within what is kept.
  expect(html.match(/<img [^>]*src="data:image\//g)).toHaveLength(PICTURES);
  expect(html).not.toMatch(/src="[^d"]|srcset=|<source|loading="lazy"/);
  expect(Buffer.byteLength(html)).toBeLessThan(4_000_000);

  await stopSite();
  await page.reload();
  const shot = page.locator('.device-snapshot').first();
  await expect(shot).toBeVisible({ timeout: 30_000 });
  const frame = shot.locator('iframe').contentFrame();
  await expect(frame.locator('h1')).toHaveText('Many large pictures');
  const widths = () =>
    frame.locator('img').evaluateAll((els) => els.map((el) => (el as HTMLImageElement).naturalWidth));
  await expect.poll(async () => (await widths()).filter((w) => w > 0).length, { timeout: 30_000 }).toBe(PICTURES);
  // Each in the box it had, drawn no larger than the 400 px it was.
  const shown = await frame.locator('img').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(shown.every((w) => Math.round(w) === 120)).toBe(true);
  // And each sharper than the 120 px it is shown at, for this screen.
  const drawn = await widths();
  expect(drawn.every((w) => w > 120 && w <= SIDE)).toBe(true);
  // Nothing was asked for from the snapshot: no picture.
  expect(refused.filter((u) => /\.png/.test(u))).toEqual([]);
});

test('with every request from a snapshot refused, an element in it is still picked', async ({ page }) => {
  test.setTimeout(60_000);
  const refused = await refuseSnapshotRequests(page);
  await page.goto('/__canvas/');
  const shot = page.locator('.device-snapshot').first();
  await expect(shot).toBeVisible({ timeout: 30_000 });
  // The inspector is in the page: the board hands the pointer to it, and a press on an element picks it.
  await expect(shot).toHaveClass(/is-reading/, { timeout: 20_000 });
  await shot.locator('iframe').contentFrame().locator('h1').click();
  await expect(page.locator('.sel-name')).toContainText('h1');
  await expect(page.locator('.sel-readonly')).toContainText('Last-seen snapshot');
  // It asked for no script of its own.
  expect(refused.filter((u) => /inspector|\.js(\?|$)/.test(u))).toEqual([]);
});

test('a resting screen looked at above 100% takes its pictures again, sharp enough for the zoom, and only once', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  // The first flow here stops the site; run by itself, this one finds it still up.
  if (!site) await startSite();
  // None kept from before: a sharp one of this page would stay over the plain copies this starts from.
  await fs.rm(path.join(project, '.canvas/snapshots'), { recursive: true, force: true });
  // Eight screens of one page: the two in the middle are the ones that rest.
  const at = [-2000, -1500, -1000, 1000, 1500, 2000, -250, 250];
  const frames = at.map((x, i) => ({ id: `z${i}`, path: '/few', device: 'Mobile', x, y: 0 }));
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/?rest-after=2000');
  await page.mouse.move(5, 450);
  const resting = page.locator('[data-canvas-item="frame:z6"] .device-snapshot');
  await expect(resting).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('[data-canvas-item="frame:z6"] > iframe')).toHaveCount(0);

  /** The natural widths of the pictures in the page's kept snapshot, and when it was taken. */
  const kept = async () => {
    const taken = await listed(request, '/few');
    const html = await fs.readFile(path.join(project, '.canvas/snapshots', `${taken?.id}.html`), 'utf8');
    const widths = await page.evaluate(
      (sources) =>
        Promise.all(sources.map(async (src) => (await createImageBitmap(await (await fetch(src)).blob())).width)),
      [...html.matchAll(/<img [^>]*src="(data:image\/[^"]+)"/g)].map((m) => m[1]),
    );
    return { widths, takenAt: taken?.takenAt ?? 0 };
  };
  const before = await kept();
  // Drawn for this screen's two px to the point.
  expect(before.widths).toEqual([240, 240]);

  // 100%, then in: the board is past 150%. The pointer is over the panel, so no screen is woken by it.
  await page.mouse.move(1200, 450);
  await page.keyboard.press('Shift+0');
  await page.keyboard.press('Meta+Equal');
  await page.keyboard.press('Meta+Equal');
  await page.keyboard.press('Meta+Equal');
  await expect.poll(async () => (await kept()).widths, { timeout: 60_000 }).toEqual([360, 360]);
  const sharp = await kept();

  // Back at 100%, and in again at the same step: nothing is retaken, though it's looked at for longer than it took.
  await page.keyboard.press('Shift+0');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Meta+Equal');
  await page.waitForTimeout(10_000);
  expect((await kept()).takenAt).toBe(sharp.takenAt);

  // The board opened again: every screen's page loads and sends a 100% copy of the same page, and the sharp one stays.
  await page.goto('/__canvas/?rest-after=2000');
  await expect.poll(async () => (await kept()).takenAt, { timeout: 60_000 }).toBeGreaterThan(sharp.takenAt);
  expect((await kept()).widths).toEqual([360, 360]);
});

test('a zoomed, resting screen is sharpened again each time another screen saves its changed page soft', async ({
  page,
  request,
}) => {
  test.setTimeout(300_000);
  if (!site) await startSite();
  await fs.rm(path.join(project, '.canvas/snapshots'), { recursive: true, force: true });
  const at = [-2000, -1500, -1000, 1000, 1500, 2000, -250, 250];
  const frames = at.map((x, i) => ({ id: `z${i}`, path: '/few', device: 'Mobile', x, y: 0 }));
  const save = (list: typeof frames) =>
    request.post('/__canvas/api/board/saved', { data: { version: 2, frames: list, notes: [], connectors: [] } });
  await save(frames);
  await page.goto('/__canvas/?rest-after=2000');
  await page.mouse.move(5, 450);
  await expect(page.locator('[data-canvas-item="frame:z6"] .device-snapshot')).toBeVisible({ timeout: 60_000 });

  /** The kept page's heading and the natural widths of its pictures. */
  const kept = async () => {
    const taken = await listed(request, '/few');
    const html = await fs.readFile(path.join(project, '.canvas/snapshots', `${taken?.id}.html`), 'utf8');
    const widths = await page.evaluate(
      (sources) =>
        Promise.all(sources.map(async (src) => (await createImageBitmap(await (await fetch(src)).blob())).width)),
      [...html.matchAll(/<img [^>]*src="(data:image\/[^"]+)"/g)].map((m) => m[1]),
    );
    return { heading: /<h1[^>]*>([^<]*)</.exec(html)?.[1], widths };
  };
  await page.mouse.move(1200, 450);
  await page.keyboard.press('Shift+0');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Meta+Equal');
  await expect.poll(async () => (await kept()).widths, { timeout: 60_000 }).toEqual([360, 360]);

  /** The headings of the pages sent at 100%: by a screen the board never asked for a sharper one. */
  const soft: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'PUT' || !r.url().endsWith('/__canvas/api/snapshots')) return;
    const body = r.postDataJSON() as { html: string; sharp?: boolean };
    if (!body.sharp) soft.push(/<h1[^>]*>([^<]*)</.exec(body.html)?.[1] ?? '');
  });
  /** The page changes, and a screen added from outside saves it at 100% over the sharp copy. */
  const changedAndSavedSoft = async (heading: string, list: typeof frames) => {
    few = FEW.replace('Two large pictures', heading);
    await save(list);
    await expect.poll(() => soft, { timeout: 60_000 }).toContain(heading);
    await expect.poll(kept, { timeout: 90_000 }).toEqual({ heading, widths: [360, 360] });
  };
  // Six new screens each time, far off: with them the most recently seen, those in view rest again (six stay live).
  const six = (name: string, x: number) =>
    Array.from({ length: 6 }, (_, i) => ({ id: `${name}${i}`, path: '/few', device: 'Mobile', x: x + i * 500, y: 0 }));
  try {
    const first = [...frames, ...six('late', 6000)];
    // The first is put right by the refresh a changed page gets, which a page gets once in 5 minutes.
    await changedAndSavedSoft('Changed once', first);
    await changedAndSavedSoft('Changed twice', [...first, ...six('later', 9000)]);
  } finally {
    few = FEW;
  }
});
