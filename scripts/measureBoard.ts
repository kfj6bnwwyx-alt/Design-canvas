// What a board of many screens costs while nobody touches it: the CPU time
// Chrome spends on it, per second, and how many frames the pages draw.
//
//   npx tsx scripts/measureBoard.ts [--screens 24] [--seconds 10] [--motion] [--redraw] [--clock] [--ping 2500] [--poll 2500] [--hover] [--select] [--rest] [--close] [--window] [--trace] [--cards 40] [--text 0] [--port 4490]
//
// It serves a page of its own, starts the built canvas on it with a board of
// that many screens in a folder it throws away, and opens the board in a
// Chrome nobody sees (or, with `--window`, one that shows). `--motion` gives each page a CSS animation that never ends, `--redraw` a
// script that changes the page every frame, `--clock` a timer that changes it every second, `--ping` a `setInterval` that
// changes nothing, every that many milliseconds (as Next's dev client pings its server, `on-demand-entries-client`),
// `--poll` a poll at that period written the usual way, `fetch` then `setTimeout(() => poll(), ms)` with a new closure
// each round, showing what it got. `--hover` rests the pointer on a screen, which draws
// the hover box there; `--select` picks an element in one, which keeps it in use wherever the pointer is (in a real
// window the machine's own pointer, elsewhere, can take the hover away). `--rest` lets screens nobody is using rest as their snapshots (after waiting for them to), where
// without it every screen is kept live (the View menu's *Keep every screen live*); the report says how many rest and
// how much memory every Chrome process holds (resident size, which counts pages the processes share more than once, and on macOS the footprint, which doesn't).
// `--close` zooms in on the first screen once the board has settled, as someone working on it would, so most of the others
// are out of view. `--window` opens the board in a real window.
// `--trace` takes a Chrome performance trace after the CPU has been measured, and says which threads used it, and on what
// (boardTrace.ts).
// `--cards` is how many cards each page has, three elements each: 40 is a light page, 1000 a heavy one. `--text` adds that
// many kilobytes of hidden text, so the page's saved copy is that much larger (the report says its size, `savedPageKB`).
// Run `npm run build` first: it measures what's in dist/.

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import type { Browser, Page } from 'playwright-core';
import { fetchAsPage } from '../server/fetchAsPage.ts';
import { takeTrace, threadCosts } from './boardTrace.ts';

const DEFAULT_CANVAS_PORT = 4490;
const COLUMNS = 6;
/** A Laptop screen's width and height on the board, with room between. */
const CELL = { width: 1360, height: 1000 };
/**
 * Each screen's own height. The page is about 3500 px tall, so a screen with no height would fit to that, and rows
 * spaced `CELL.height` apart would all overlap: the numbers would describe a board nobody has. A height of its own
 * keeps the screens in their cells, and the page scrolls inside.
 */
const SCREEN_HEIGHT = 900;
/** How many of the most recently used screens stay live whatever else rests (src/shell/resting.ts). */
const LIVE_LIMIT = 6;
/** How long a screen waits before it rests when measuring, in ms: a measurement can't wait for the usual. */
const REST_AFTER_MS = 2000;
/** Time for every screen to load, arrive (its loops are held only 5 s after its load) and stand still before measuring. */
const SETTLE_MS = 10_000;
const TRACE_SECONDS = 5;

interface Options {
  screens: number;
  seconds: number;
  motion: boolean;
  redraw: boolean;
  clock: boolean;
  ping: number;
  poll: number;
  hover: boolean;
  select: boolean;
  rest: boolean;
  close: boolean;
  window: boolean;
  trace: boolean;
  cards: number;
  /** Kilobytes of hidden text on each page, on top of the cards. */
  text: number;
  /** The canvas's port; it also takes the next two (its app's and its drafts') and the one after, for the page. */
  port: number;
}

function options(): Options {
  const { values } = parseArgs({
    options: {
      screens: { type: 'string', default: '24' },
      seconds: { type: 'string', default: '10' },
      motion: { type: 'boolean', default: false },
      redraw: { type: 'boolean', default: false },
      clock: { type: 'boolean', default: false },
      ping: { type: 'string', default: '0' },
      poll: { type: 'string', default: '0' },
      hover: { type: 'boolean', default: false },
      select: { type: 'boolean', default: false },
      rest: { type: 'boolean', default: false },
      close: { type: 'boolean', default: false },
      window: { type: 'boolean', default: false },
      trace: { type: 'boolean', default: false },
      cards: { type: 'string', default: '40' },
      text: { type: 'string', default: '0' },
      port: { type: 'string', default: String(DEFAULT_CANVAS_PORT) },
    },
  });
  return {
    screens: Number(values.screens),
    seconds: Number(values.seconds),
    motion: values.motion,
    redraw: values.redraw,
    clock: values.clock,
    ping: Number(values.ping),
    poll: Number(values.poll),
    hover: values.hover,
    select: values.select,
    rest: values.rest,
    close: values.close,
    window: values.window,
    trace: values.trace,
    cards: Number(values.cards),
    text: Number(values.text),
    port: Number(values.port),
  };
}

const MOTION = `<style>@keyframes spin { to { transform: rotate(360deg); } }
  .spin { width: 80px; height: 80px; background: #4f8cff; animation: spin 2s linear infinite; }</style>
  <div class="spin"></div>`;
const REDRAW = `<p id="n"></p>
  <script>let n = 0; const tick = () => { document.getElementById('n').textContent = String(n++); requestAnimationFrame(tick); }; tick();</script>`;

const CLOCK = `<p id="clock"></p>
  <script>setInterval(() => { document.getElementById('clock').textContent = new Date().toLocaleTimeString(); }, 1000);</script>`;

function pageHtml(opts: Options): string {
  const cards = Array.from(
    { length: opts.cards },
    (_, i) => `<section><h2>Card ${i}</h2><p>Some text in card ${i}.</p></section>`,
  );
  const ping = opts.ping
    ? `<script>setInterval(() => { window.pings = (window.pings || 0) + 1; }, ${opts.ping});</script>`
    : '';
  // As a page polls with `fetch` written the usual way: a new closure each round, and the result shown.
  const poll = opts.poll
    ? `<p id="polled"></p><script>const poll = () => { fetch(location.href, { method: 'HEAD' }).then(() => { document.getElementById('polled').textContent = 'polled ' + Date.now(); setTimeout(() => poll(), ${opts.poll}); }); }; setTimeout(() => poll(), ${opts.poll});</script>`
    : '';
  const moving = `${opts.motion ? MOTION : ''}${opts.redraw ? REDRAW : ''}${opts.clock ? CLOCK : ''}${ping}${poll}`;
  const text = opts.text ? `<p hidden>${'word '.repeat(opts.text * 200)}</p>` : '';
  return `<!doctype html><title>Measured page</title><body><h1>Measured page</h1>${moving}${cards.join('')}${text}</body>`;
}

/** The ports the measurement takes, all from `--port`: the canvas, its app, its drafts and the measured page. */
const portsFrom = (port: number) => ({ canvas: port, app: port + 1, drafts: port + 2, page: port + 3 });

function servePage(opts: Options): Promise<http.Server> {
  const html = pageHtml(opts);
  const server = http.createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(html));
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(portsFrom(opts.port).page, '127.0.0.1', () => resolve(server));
  });
}

function board(screens: number): object {
  const frames = Array.from({ length: screens }, (_, i) => ({
    id: `f_measure${i}`,
    path: '/',
    device: 'Laptop',
    height: SCREEN_HEIGHT,
    x: (i % COLUMNS) * CELL.width,
    y: Math.floor(i / COLUMNS) * CELL.height,
  }));
  return { version: 2, frames, notes: [], connectors: [] };
}

async function projectWith(screens: number): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-measure-'));
  await fs.mkdir(path.join(dir, '.canvas'));
  await fs.writeFile(path.join(dir, '.canvas', 'board.json'), JSON.stringify(board(screens)));
  return dir;
}

const answers = (url: string) =>
  fetch(url, { signal: AbortSignal.timeout(2000) }).then(
    (r) => r.ok,
    () => false,
  );

/** Whether anything is listening on `host`'s port, answering or not: a connection is all it takes, so nothing can hang. */
const listeningOn = (host: string, port: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (is: boolean) => {
      socket.destroy();
      resolve(is);
    };
    socket.setTimeout(2000, () => done(true));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });

/** Whether the port is taken on either loopback: a server may listen on IPv4 or IPv6 alone (Vite does, as `localhost`). */
const taken = async (port: number): Promise<boolean> =>
  (await Promise.all(['127.0.0.1', '::1'].map((host) => listeningOn(host, port)))).some(Boolean);

/** Something already on one of the ports would be measured as if it were this board, or break the run. */
async function checkPortsFree(port: number): Promise<void> {
  for (const [name, p] of Object.entries(portsFrom(port))) {
    if (await taken(p))
      throw new Error(`Something already answers on port ${p}, which the ${name} needs. Pick another with --port.`);
  }
}

async function startCanvas(project: string, port: number): Promise<ChildProcess> {
  const url = `http://localhost:${port}/__canvas/`;
  const ports = portsFrom(port);
  const args = ['bin/canvas.js', '--target', `http://127.0.0.1:${ports.page}`, '--port', String(ports.canvas)];
  args.push('--app-port', String(ports.app), '--draft-port', String(ports.drafts));
  const child = spawn('node', [...args, '--project', project, '--no-claude'], { stdio: 'ignore' });
  let exited: string | null = null;
  child.once('exit', (code) => {
    exited = `exited with code ${code}`;
  });
  child.once('error', (error) => {
    exited = `didn't start: ${error.message}`;
  });
  for (let tries = 0; tries < 100 && !exited; tries++) {
    if (await answers(url)) return child;
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill();
  throw new Error(
    exited ? `The canvas ${exited}. Is it built (npm run build)?` : `The canvas didn't answer on ${url} in 10 s.`,
  );
}

const inMB: Record<string, number> = { K: 1 / 1024, M: 1, G: 1024 };

/**
 * The megabytes the processes hold that nothing else does, as macOS counts them (Activity Monitor's *Memory*): what is
 * compressed or swapped out counts and what they share doesn't, so it moves less than resident size. Null elsewhere.
 */
function footprintMB(pids: number[]): number | null {
  if (process.platform !== 'darwin') return null;
  const args = ['-l', '1', '-stats', 'mem', ...pids.flatMap((pid) => ['-pid', String(pid)])];
  const rows = execFileSync('top', args, { encoding: 'utf8' }).split('\n');
  const held = rows.map((row) => /^(\d+)([KMG])[+-]?\s*$/.exec(row)).filter((m) => m !== null);
  return Math.round(held.reduce((sum, [, n, unit]) => sum + Number(n) * inMB[unit], 0));
}

interface Use {
  cpu: number;
  memoryMB: number;
  footprintMB: number | null;
}

/** CPU seconds every Chrome process has used so far, and the megabytes they hold now. */
async function chromeUse(browser: Browser): Promise<Use> {
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  await session.detach();
  const pids = processInfo.map((p) => p.id);
  const rows = execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')], { encoding: 'utf8' }).split('\n');
  const kilobytes = rows.reduce((sum, row) => sum + (Number.parseInt(row, 10) || 0), 0);
  return {
    cpu: processInfo.reduce((sum, p) => sum + p.cpuTime, 0),
    memoryMB: Math.round(kilobytes / 1024),
    footprintMB: footprintMB(pids),
  };
}

/** Wait until the board has put every screen it will to rest (all but the most recently used six), or say it didn't. */
async function waitForResting(page: Page, screens: number): Promise<number> {
  const want = Math.max(0, screens - LIVE_LIMIT);
  const count = () => page.locator('.device.is-resting').count();
  for (let tries = 0; tries < 120 && (await count()) < want; tries++) await page.waitForTimeout(500);
  return count();
}

/** The size of the largest saved page the project holds, in kilobytes, or null when none says. */
async function savedPageKB(port: number): Promise<number | null> {
  const body = await (await fetchAsPage(`http://localhost:${port}/__canvas/api/snapshots`)).json();
  const sizes = (body as { snapshots: { size?: number }[] }).snapshots.flatMap((s) => (s.size ? [s.size] : []));
  return sizes.length ? Math.round(Math.max(...sizes) / 1000) : null;
}

/** How many of the board's screens are at least partly inside the window. */
function screensInView(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      [...document.querySelectorAll('.device iframe')].filter((f) => {
        const r = f.getBoundingClientRect();
        return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
      }).length,
  );
}

/** Zoom in on the first screen, round its top left corner, until it fills the window. */
async function goClose(page: Page): Promise<void> {
  const width = async () => (await page.locator('.device').first().boundingBox())?.width ?? 0;
  const corner = await page.locator('.device').first().boundingBox();
  if (!corner) throw new Error('The first screen is not on the board.');
  await page.mouse.move(corner.x + 2, corner.y + 2);
  await page.keyboard.down('Control');
  for (let tries = 0; tries < 60 && (await width()) < 1000; tries++) await page.mouse.wheel(0, -20);
  await page.keyboard.up('Control');
  await page.mouse.move(2, 450);
}

/** With `--redraw`, each page's frame count so far, in board order. */
function frameCounts(page: Page): Promise<number[]> {
  return Promise.all(
    page
      .frames()
      .slice(1)
      .map((f) => f.evaluate(() => Number(document.getElementById('n')?.textContent ?? 0)).catch(() => 0)),
  );
}

/** Pick an element in the screen at the middle of the board, once its inspector is there to hear it. */
async function selectInScreen(page: Page): Promise<void> {
  for (let tries = 0; tries < 20 && (await page.locator('.sel-name').count()) === 0; tries++) {
    await page.mouse.click(700, 450);
    await page.waitForTimeout(500);
  }
  if ((await page.locator('.sel-name').count()) === 0) throw new Error('Nothing in the screen could be selected.');
}

/** What draws the board, by the name WebGL gives it, and how many frames a second the window gets. */
function drawnBy(page: Page): Promise<{ renderer: string; fps: number }> {
  return page.evaluate(async () => {
    const gl = document.createElement('canvas').getContext('webgl');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    const renderer = gl && info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'none';
    let frames = 0;
    const until = performance.now() + 1000;
    while (performance.now() < until) {
      await new Promise(requestAnimationFrame);
      frames++;
    }
    return { renderer, fps: frames };
  });
}

async function measure(browser: Browser, opts: Options) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  // Without --rest every screen is kept live, as the View menu would have it.
  if (!opts.rest) await page.addInitScript(() => localStorage.setItem('canvas:keep-live', 'on'));
  await page.goto(`http://localhost:${opts.port}/__canvas/${opts.rest ? `?rest-after=${REST_AFTER_MS}` : ''}`);
  await page.waitForSelector('.device iframe');
  if (opts.hover) await page.mouse.move(700, 450);
  if (opts.select) await selectInScreen(page);
  // A screen rests once its page's snapshot has been taken, which takes a few seconds.
  const resting = opts.rest ? await waitForResting(page, opts.screens) : 0;
  if (opts.close) await goClose(page);
  await page.waitForTimeout(SETTLE_MS);
  const before = await chromeUse(browser);
  const countsBefore = await frameCounts(page);
  await page.waitForTimeout(opts.seconds * 1000);
  const after = await chromeUse(browser);
  const used = after.cpu - before.cpu;
  const counts = await frameCounts(page);
  const traced = opts.trace ? threadCosts(await takeTrace(browser, TRACE_SECONDS), TRACE_SECONDS) : null;
  return {
    screens: await page.locator('.device').count(),
    livePages: await page.locator('.device > iframe').count(),
    resting: await page.locator('.device.is-resting').count(),
    ...(opts.rest && { restingBeforeSettling: resting }),
    inView: await screensInView(page),
    frames: page.frames().length - 1,
    window: opts.window,
    cards: opts.cards,
    ...(opts.rest && { savedPageKB: await savedPageKB(opts.port) }),
    motion: opts.motion,
    redraw: opts.redraw,
    clock: opts.clock,
    ping: opts.ping,
    poll: opts.poll,
    hover: opts.hover,
    select: opts.select,
    ...(await drawnBy(page)),
    cpuPercent: Math.round((used / opts.seconds) * 1000) / 10,
    memoryMB: after.memoryMB,
    footprintMB: after.footprintMB,
    ...(traced && { traced }),
    // With --redraw: how many screens' pages drew frames while measured.
    ...(opts.redraw && {
      drawing: counts.filter((n, i) => n > (countsBefore[i] ?? 0)).length,
      framesDrawn: counts.reduce((sum, n, i) => sum + n - (countsBefore[i] ?? 0), 0),
    }),
  };
}

async function main(): Promise<void> {
  const opts = options();
  const { chromium } = await import('playwright-core');
  await checkPortsFree(opts.port);
  const server = await servePage(opts);
  const project = await projectWith(opts.screens);
  let canvas: ChildProcess | undefined;
  let browser: Browser | undefined;
  try {
    canvas = await startCanvas(project, opts.port);
    browser = await chromium.launch({ channel: 'chrome', headless: !opts.window });
    console.log(JSON.stringify(await measure(browser, opts)));
  } finally {
    await browser?.close();
    canvas?.kill();
    server.close();
    await fs.rm(project, { recursive: true, force: true });
  }
}

await main();
