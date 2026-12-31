import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { openOutline, showComments } from './helpers.ts';
import { expect, type Page, request, test } from './test.ts';

// Resting screens (SPEC.md, "Last-seen snapshots"): on a board of more screens than the live limit, a screen nobody is
// using stands as its last-seen snapshot, and comes back live when it's used. A canvas of its own, in front of a small
// site this file serves, with a board of nine screens written into its .canvas/ before it starts. The page opens with
// `?rest-after=2000`, which shortens how long an unused screen waits (restTimes in src/shell/restingFacts.ts).

// One canvas and site per worker, so `--workers 6 --repeat-each 12` loads the machine instead of sharing one canvas.
const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5272 + W;
const CANVAS = 4572 + 4 * W;
const ORIGIN = `http://localhost:${CANVAS}`;
const SCREENS = 10;
/** The screen showing /edit, and the one showing a page that takes a while to arrive. */
const EDIT = 8;
const ARRIVE = 9;
const LIVE_LIMIT = 6;
const REST_AFTER = 2000;

/** Tall enough that its screen's fitted height is its own, not the device's. */
const body = (title: string, rest = '') =>
  `<!doctype html><html><head><title>${title}</title><style>body{margin:0}h1{font-size:20px;margin:0}.tall{height:1000px}</style></head>
<body><h1 class="title">${title}</h1><p id="note">${rest}</p><div class="tall"></div></body></html>`;

/** A page that takes two and a half seconds to arrive from frames, and has a loop that never ends. */
const ARRIVING = `<!doctype html><title>Arriving</title><style>.tall{height:1000px}</style><h1>Arriving</h1>
<p id="count">0</p><p id="loop">0</p><div class="tall"></div><script>
const begin = performance.now(), count = document.getElementById('count');
const step = (now) => { const d = Math.min(1, (now - begin) / 2400); count.textContent = String(Math.round(d * 100)); if (d < 1) requestAnimationFrame(step); else count.dataset.done = '1'; };
requestAnimationFrame(step);
let n = 0; const loop = () => { document.getElementById('loop').textContent = String(++n); requestAnimationFrame(loop); };
requestAnimationFrame(loop);
</script>`;

const pages: Record<string, string> = {
  '/arrive': ARRIVING,
  '/': body('Resting fixture'),
  // A block well in from the top, small beside its screen, for a line's end to be let go on.
  '/edit': body(
    'Edit target',
    '<b class="low" style="position:absolute;top:150px;left:60px;width:270px;height:150px">Low</b>',
  ),
};

let site: http.Server;
let canvas: ChildProcess;
let project: string;

const id = (i: number) => `f_rest${i}`;
const device = (p: Page, i: number) => p.locator(`[data-canvas-item="frame:${id(i)}"]`);
/** The live page's frame: a direct child of the screen, where its snapshot's is inside `.device-snapshot`. */
const live = (p: Page, i: number) => device(p, i).locator('> iframe');
const snapshot = (p: Page, i: number) => device(p, i).locator('.device-snapshot');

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
  // Not in the system's temporary folder, whose notice would lie over the screens these flows point at.
  const projects = path.resolve('node_modules/.canvas-e2e');
  await fs.mkdir(projects, { recursive: true });
  project = await fs.mkdtemp(path.join(projects, 'resting-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  await fs.mkdir(path.join(project, '.canvas'));
  const frames = Array.from({ length: SCREENS }, (_, i) => ({
    id: id(i),
    // The last one is another page, so an edit to it belongs to it alone.
    path: i === EDIT ? '/edit' : i === ARRIVE ? '/arrive' : '/',
    device: 'Mobile',
    x: (i % 3) * 500,
    y: Math.floor(i / 3) * 1100,
  }));
  const board = { version: 2, frames, notes: [], connectors: [] };
  await fs.writeFile(path.join(project, '.canvas', 'board.json'), JSON.stringify(board));
  site = http.createServer((req, res) => {
    const html = pages[new URL(req.url ?? '/', 'http://x').pathname];
    if (!html) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html);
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
});

const snapshotPages = async (p: Page) =>
  [
    ...new Set(
      ((await (await p.request.get('/__canvas/api/snapshots')).json()).snapshots as { page: string }[]).map(
        (s) => s.page,
      ),
    ),
  ].sort();

/** The board, open, with its snapshots kept: resting needs a snapshot of each page, taken after it loaded. */
async function openBoard(p: Page) {
  await p.goto(`/__canvas/?rest-after=${REST_AFTER}`);
  await expect(live(p, 0)).toHaveCount(1);
  // Off the screens, so nothing is in use.
  await p.mouse.move(5, 450);
  await expect.poll(() => snapshotPages(p), { timeout: 30_000 }).toEqual(['/', '/arrive', '/edit']);
}

/**
 * Click the heading of a screen's page. The board is zoomed out to hold nine screens, and a click in a frame's own
 * coordinates doesn't go through that, so the point is worked out from the screen's box: the heading is at the top left.
 */
async function clickHeading(p: Page, i: number) {
  const box = await device(p, i).boundingBox();
  if (!box) throw new Error(`screen ${i} is not on the board`);
  const scale = box.width / 390;
  await p.mouse.click(box.x + 40 * scale, box.y + 10 * scale);
}

const resting = (p: Page) => p.locator('.device.is-resting');

/**
 * Discard the edit just made and wait until the project holds none. The board saves its edits to the project a moment
 * after each change (src/shell/useSavedEdits.ts), and a board opened by the next flow loads what the project holds:
 * an edit left there keeps its screens live (restingNeeds.ts), so a flow that ends before the save lands starts the
 * next one with screens that can't rest.
 */
async function discardEdit(p: Page) {
  await p.getByRole('button', { name: 'Discard edit' }).click();
  await expect
    .poll(
      async () =>
        ((await (await p.request.get('/__canvas/api/edits/tracked')).json()) as { edits?: unknown[] } | null)?.edits ??
        [],
      { timeout: 10_000 },
    )
    .toEqual([]);
}

test('screens nobody is using come to rest, beyond the six most recently used, and show their snapshots', async ({
  page,
}) => {
  test.setTimeout(90_000);
  await openBoard(page);
  await expect(resting(page)).toHaveCount(SCREENS - LIVE_LIMIT, { timeout: 30_000 });
  // A resting screen has no live page, shows its snapshot, and says so on its name bar.
  const rested = await resting(page).evaluateAll((els) =>
    els.map((e) => e.getAttribute('data-canvas-item')?.replace('frame:', '')),
  );
  for (const frame of rested) {
    const el = page.locator(`[data-canvas-item="frame:${frame}"]`);
    await expect(el.locator('> iframe')).toHaveCount(0);
    await expect(el.locator('.device-snapshot')).toHaveCount(1);
    await expect(el.locator('.device-resting')).toHaveAttribute('aria-label', 'Resting');
    // No "last seen, loading" tag: the name bar says it.
    await expect(el.locator('.device-snapshot-tag')).toHaveCount(0);
  }
  await expect(page.locator('.device > iframe')).toHaveCount(LIVE_LIMIT);
  // Nothing was written to the project's board, and a reload starts from live pages again.
  const saved = JSON.parse(await fs.readFile(path.join(project, '.canvas', 'board.json'), 'utf8'));
  expect(JSON.stringify(saved)).not.toMatch(/rest(ing)?"/i);
});

test('a screen rests only once its page has arrived, so what it shows as a snapshot is complete', async ({ page }) => {
  test.setTimeout(90_000);
  await openBoard(page);
  await expect(resting(page)).toHaveCount(SCREENS - LIVE_LIMIT, { timeout: 30_000 });
  const shot = snapshot(page, ARRIVE).locator('iframe').contentFrame();
  await expect(shot.locator('h1')).toHaveText('Arriving');
  await expect(shot.locator('#count')).toHaveText('100');
  await expect(shot.locator('#count')).toHaveAttribute('data-done', '1');
});

test('hovering a resting screen brings its live page back, with no change to its size', async ({ page }) => {
  test.setTimeout(90_000);
  await openBoard(page);
  const target = device(page, 6);
  await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
  const before = await target.boundingBox();
  if (!before) throw new Error('the resting screen is not on the board');

  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
  // The live page loads under the snapshot, which stays until the page has said it's ready: no blank, no jump.
  await expect(target).not.toHaveClass(/is-resting/);
  await expect(live(page, 6)).toHaveCount(1);
  const during = await target.boundingBox();
  expect(during?.height).toBeCloseTo(before.height, 0);
  await expect(snapshot(page, 6)).toHaveCount(0, { timeout: 20_000 });
  await expect(live(page, 6).contentFrame().locator('h1')).toHaveText('Resting fixture');
  const after = await target.boundingBox();
  expect(after?.height).toBeCloseTo(before.height, 0);
  expect(after?.width).toBeCloseTo(before.width, 0);
  await expect(device(page, 6).locator('.device-resting')).toHaveCount(0);
});

test('stepping onto a resting screen shows its snapshot, and its live page takes over', async ({ page }) => {
  test.setTimeout(90_000);
  await openBoard(page);
  const target = device(page, EDIT);
  await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
  await expect(snapshot(page, EDIT)).toHaveCount(1);
  await page.keyboard.press('p');
  const list = page.getByRole('dialog', { name: 'Step through' }).getByRole('navigation', { name: 'Screens' });
  // What the screen holds the moment the step picks it: the snapshot, before any live page has arrived.
  await target.evaluate((el) => {
    new MutationObserver((_, watch) => {
      if (!el.querySelector(':scope > iframe')) return;
      Object.assign(window, { __covered: !!el.querySelector('.device-snapshot') });
      watch.disconnect();
    }).observe(el, { childList: true, subtree: true });
  });
  await list.getByRole('button').nth(EDIT).click();
  await expect(target).not.toHaveClass(/is-resting/);
  await expect(live(page, EDIT)).toHaveCount(1);
  expect(await page.evaluate(() => (window as { __covered?: boolean }).__covered)).toBe(true);
  await expect(snapshot(page, EDIT)).toHaveCount(0, { timeout: 20_000 });
  await expect(live(page, EDIT).contentFrame().locator('h1')).toHaveText('Edit target');
  await page.keyboard.press('Escape');
});

test('a resting screen selected with Layers open gets its rows once it is live', async ({ page }) => {
  test.setTimeout(90_000);
  await openBoard(page);
  await openOutline(page);
  const target = device(page, 7);
  await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
  // A page that takes longer to come back than a screen is given to answer.
  await page.route(
    (url) => url.pathname === '/',
    async (route) => {
      await new Promise((r) => setTimeout(r, 8000));
      await route.continue().catch(() => {});
    },
  );
  // From the list, so nothing touches its page. A selected screen is woken (useResting); the tree has to wait for it.
  await page.getByRole('listbox').getByRole('option').nth(7).click();
  await expect(target).toHaveClass(/is-selected/);
  await page.getByRole('tab', { name: 'Layers' }).click();
  await page.waitForTimeout(4000);
  // Looked at once: a screen still coming back is not one that doesn't answer.
  expect(await page.getByText("This screen isn't answering").count()).toBe(0);
  await expect(page.getByRole('treeitem', { name: /^Resting fixture, h1\.title/ })).toBeVisible({ timeout: 20_000 });
  await expect(target).not.toHaveClass(/is-resting/);
});

test('an element picked on a resting screen stays selected once its live page is back', async ({ page }) => {
  test.setTimeout(90_000);
  await openBoard(page);
  const target = device(page, 7);
  await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
  const shot = snapshot(page, 7);
  // Its inspector answers, and the board hands it the pointer.
  await expect(shot).toHaveClass(/is-reading/, { timeout: 20_000 });
  await clickHeading(page, 7);

  await expect(live(page, 7)).toHaveCount(1);
  await expect(snapshot(page, 7)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.sel-name')).toContainText('h1');
  await expect(page.locator('.sel-readonly')).toHaveCount(0);
  await expect(page.locator('fieldset.sel-fields')).toHaveJSProperty('disabled', false);
  // And it's the live page that has it: a change shows there.
  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
  await expect(live(page, 7).contentFrame().locator('h1')).toHaveCSS('font-size', '30px');
  await discardEdit(page);
});

test('a press on a resting screen in the first seconds, while snapshots are still being replaced, picks', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openBoard(page);
  await expect(device(page, EDIT)).toHaveClass(/is-resting/, { timeout: 30_000 });
  await expect(snapshot(page, EDIT)).toHaveClass(/is-reading/, { timeout: 20_000 });
  await clickHeading(page, EDIT);
  await expect(page.locator('.sel-name')).toContainText('h1');
});

test('an edit to a resting screen is applied once it is live, and verifies', async ({ page }) => {
  test.setTimeout(120_000);
  await openBoard(page);
  const target = device(page, EDIT);
  await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
  const shot = snapshot(page, EDIT);
  await expect(shot).toHaveClass(/is-reading/, { timeout: 20_000 });
  await clickHeading(page, EDIT);
  await expect(snapshot(page, EDIT)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('fieldset.sel-fields')).toHaveJSProperty('disabled', false);

  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
  const h1 = live(page, EDIT).contentFrame().locator('h1');
  await expect(h1).toHaveCSS('font-size', '30px');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();

  // The screen has an edit on its page now: it stays live however long it's left alone.
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${CANVAS}/__canvas/mcp`)));
  const [sent] = await claude
    .callTool({ name: 'get_pending_edits', arguments: {} })
    .then((r) => JSON.parse((r.content as { text: string }[])[0].text).edits);
  // Claude applies it (a stylesheet stands in for the source change); the canvas measures the live page and says so.
  await live(page, EDIT)
    .contentFrame()
    .locator('head')
    .evaluate((head) => {
      const style = document.createElement('style');
      style.textContent = 'h1 { font-size: 30px !important; }';
      head.append(style);
    });
  await claude.callTool({ name: 'mark_applied', arguments: { id: sent.id, note: 'src/App.tsx:1' } });
  await claude.close();
  await expect(page.locator('.edit-state')).toHaveClass(/is-verified/);
  await expect(target).not.toHaveClass(/is-resting/);
  // Verified, and a snapshot taken after it: the edit no longer holds the screen live. Other screens are used, so this
  // one is no longer among the six most recent, and it rests, showing the page with the edit in it.
  await page.mouse.move(5, 450);
  await page.keyboard.press('Escape');
  for (const i of [0, 1, 2, 3, 4, 5]) {
    await device(page, i).hover();
    await page.waitForTimeout(2600);
  }
  await page.mouse.move(5, 450);
  await expect(target).toHaveClass(/is-resting/, { timeout: 90_000 });
  await expect(snapshot(page, EDIT)).toHaveCount(1);
  if (process.env.CANVAS_SHOTS)
    await page.screenshot({ path: path.join(process.env.CANVAS_SHOTS, 'verified-edit-rests.png') });
  // Choosing the edit in the list wakes the screen first, then selects its element.
  await page.locator('.edit-target').first().click();
  await expect(target).not.toHaveClass(/is-resting/, { timeout: 20_000 });
  await expect(page.locator('fieldset.sel-fields')).toHaveJSProperty('disabled', false, { timeout: 20_000 });
  // Discarded, so the next flow starts from the board as it was.
  await discardEdit(page);
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
});

test('an app that went down and came back has its resting screens take new snapshots, with no live screen showing their page', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await openBoard(page);
  const target = device(page, EDIT);
  await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
  const editTakenAt = async () =>
    (
      (await (await page.request.get('/__canvas/api/snapshots')).json()).snapshots as {
        page: string;
        takenAt: number;
      }[]
    )
      .filter((s) => s.page === '/edit')
      .reduce((latest, s) => Math.max(latest, s.takenAt), 0);
  const appUp = async () => ((await (await page.request.get('/__canvas/api/app')).json()) as { up: boolean }).up;
  const before = await editTakenAt();
  expect(before).toBeGreaterThan(0);

  // The app goes away, and the board learns of it.
  site.closeAllConnections();
  await new Promise<void>((resolve) => site.close(() => resolve()));
  await expect.poll(appUp, { timeout: 20_000 }).toBe(false);
  await page.waitForTimeout(4500);
  await new Promise<void>((resolve) => site.listen(SITE, '127.0.0.1', resolve));
  await expect.poll(appUp, { timeout: 20_000 }).toBe(true);

  // Only /edit's own screen shows that page, and it rests: it is woken to take a new snapshot, and rests again.
  await expect.poll(editTakenAt, { timeout: 90_000 }).toBeGreaterThan(before);
  await expect(target).toHaveClass(/is-resting/, { timeout: 40_000 });
});

test('Keep every screen live brings them all back and stops screens resting', async ({ page }) => {
  test.setTimeout(120_000);
  await openBoard(page);
  await expect(resting(page)).toHaveCount(SCREENS - LIVE_LIMIT, { timeout: 30_000 });

  await page.getByRole('button', { name: 'Show or hide' }).click();
  const keep = page.getByRole('menuitemcheckbox', { name: 'Keep every screen live' });
  await expect(keep).toHaveAttribute('aria-checked', 'false');
  await keep.click();
  await expect(keep).toHaveAttribute('aria-checked', 'true');
  await expect(resting(page)).toHaveCount(0);
  await expect(page.locator('.device > iframe')).toHaveCount(SCREENS, { timeout: 30_000 });
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 20_000 });

  // Remembered in this browser, so a reload keeps every screen live, from the start.
  await page.reload();
  await expect(page.locator('.device > iframe')).toHaveCount(SCREENS, { timeout: 30_000 });
  await page.getByRole('button', { name: 'Show or hide' }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'Keep every screen live' })).toHaveAttribute(
    'aria-checked',
    'true',
  );

  // Turned off again, they rest again.
  await page.getByRole('menuitemcheckbox', { name: 'Keep every screen live' }).click();
  await page.mouse.move(5, 450);
  await expect(resting(page)).toHaveCount(SCREENS - LIVE_LIMIT, { timeout: 40_000 });
});

/**
 * The centres of the comment pins that belong to screen `i`: pins are drawn over the board, not inside the screen, and a
 * pin hangs above the point it marks, so a pin belongs to the screen its bottom edge is over.
 */
const pinsOn = (p: Page, i: number) =>
  p.locator('.comment-pin[data-thread]').evaluateAll((pins, frame) => {
    const box = document.querySelector(`[data-canvas-item="frame:${frame}"]`)?.getBoundingClientRect();
    if (!box) return [];
    return pins
      .map((pin) => pin.getBoundingClientRect())
      .filter(
        (r) =>
          r.x + r.width / 2 >= box.x && r.x + r.width / 2 <= box.right && r.bottom >= box.y && r.bottom <= box.bottom,
      )
      .map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }));
  }, id(i));

const headingThread = {
  anchor: {
    kind: 'element',
    page: '/',
    selector: 'h1.title',
    text: 'Resting fixture',
    html: '<h1 class="title">',
    offset: { x: 0.5, y: 0.5 },
  },
  breakpoint: 'Mobile',
  body: 'Heading is too small',
};

test('a comment pinned on a resting screen keeps its pin, and its thread stays open, as the screen wakes', async ({
  page,
}) => {
  test.setTimeout(120_000);
  // A thread on the page's heading, which every screen showing "/" has: each of them draws a pin for it.
  expect((await page.request.post('/__canvas/api/comments', { data: headingThread })).ok()).toBe(true);
  try {
    await openBoard(page);
    const target = device(page, 6);
    await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
    await expect(live(page, 6)).toHaveCount(0);
    // Resting, its pin is placed on it from its snapshot, whose inspector finds the element. Waited for first: until
    // the snapshot can be read, the pin seen may still be the live page's, which goes as the screen comes to rest.
    await expect(snapshot(page, 6)).toHaveClass(/is-reading/, { timeout: 20_000 });
    await expect.poll(() => pinsOn(page, 6), { timeout: 20_000 }).toHaveLength(1);

    // Open from that pin. A comment open on a screen keeps it live (restingNeeds.ts), so the screen wakes.
    const [spot] = await pinsOn(page, 6);
    await page.mouse.click(spot.x, spot.y);
    const card = page.getByRole('region', { name: 'Comment', exact: true });
    await expect(card).toContainText('Heading is too small');
    await expect(target).not.toHaveClass(/is-resting/);
    await expect(snapshot(page, 6)).toHaveCount(0, { timeout: 20_000 });
    await expect(live(page, 6).contentFrame().locator('h1')).toHaveText('Resting fixture');

    // Awake: the thread is still open and unresolved, and its pin is on the same screen, found in the live page now.
    await expect(card).toContainText('Heading is too small');
    await expect.poll(() => pinsOn(page, 6)).toHaveLength(1);
    const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
    expect(threads).toMatchObject([{ resolved: false }]);
  } finally {
    const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
    for (const t of threads) await page.request.post('/__canvas/api/comments/delete', { data: { id: t.id } });
  }
});

test('a resting screen still follows its comment pin when its snapshot is loaded anew', async ({ page }) => {
  test.setTimeout(120_000);
  expect((await page.request.post('/__canvas/api/comments', { data: headingThread })).ok()).toBe(true);
  try {
    await openBoard(page);
    // Every screen that is going to rest has, so nothing else on the board changes from here.
    await expect(resting(page)).toHaveCount(SCREENS - LIVE_LIMIT, { timeout: 30_000 });
    await expect(device(page, 6)).toHaveClass(/is-resting/);
    await expect(snapshot(page, 6)).toHaveClass(/is-reading/, { timeout: 20_000 });
    await expect.poll(() => pinsOn(page, 6), { timeout: 20_000 }).toHaveLength(1);
    const [before] = await pinsOn(page, 6);

    // Its snapshot says it is ready a second time, as a newer one that takes its place does: the page in the frame is
    // loaded anew, and its heading moved. The pin goes with it only if the new page was told to follow it.
    const frame = snapshot(page, 6).locator('iframe');
    const heading = frame.contentFrame().locator('h1');
    await heading.evaluate((h) => h.setAttribute('data-old', ''));
    await frame.evaluate((f: HTMLIFrameElement) => {
      const { src } = f;
      f.src = src;
    });
    await expect(frame.contentFrame().locator('h1:not([data-old])')).toHaveCount(1);
    await heading.evaluate((h) => {
      h.style.marginTop = '400px';
    });
    await expect.poll(async () => (await pinsOn(page, 6))[0]?.y ?? 0).toBeGreaterThan(before.y + 30);
  } finally {
    const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
    for (const t of threads) await page.request.post('/__canvas/api/comments/delete', { data: { id: t.id } });
  }
});

/** Zoom in beside the first screen's top left corner until it's shown at its own size: the rows below are far out of view. */
async function goClose(p: Page) {
  const corner = await device(p, 0).boundingBox();
  if (!corner) throw new Error('the first screen is not on the board');
  const width = async () => (await device(p, 0).boundingBox())?.width ?? 0;
  await p.mouse.move(corner.x - 4, corner.y + 4);
  await p.keyboard.down('Control');
  for (let i = 0; i < 60 && (await width()) < 390; i++) await p.mouse.wheel(0, -20);
  await p.keyboard.up('Control');
  expect(await width()).toBeGreaterThanOrEqual(390);
}

/** A page whose saved copy is heavy, over half a megabyte. */
const heavy = (title: string) => body(title, 'word '.repeat(130_000));

/** Wait until the project holds a heavy saved copy of `of`, on a board that is open. */
async function heavyCopyKept(p: Page, of: string) {
  const sizeOf = async () => {
    const { snapshots } = await (await p.request.get('/__canvas/api/snapshots')).json();
    return (snapshots as { page: string; size?: number }[]).find((s) => s.page === of)?.size ?? 0;
  };
  await expect.poll(sizeOf, { timeout: 30_000 }).toBeGreaterThanOrEqual(500_000);
}

const snapshotFrame = (p: Page, i: number) => snapshot(p, i).locator('iframe');

test('a resting screen far from view with a heavy saved page has no frame for it, and gets it back when panned to', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const light = pages['/'];
  try {
    pages['/'] = heavy('Resting fixture');
    await openBoard(page);
    await heavyCopyKept(page, '/');
    const target = device(page, 7);
    await expect(target).toHaveClass(/is-resting/, { timeout: 30_000 });
    await expect(device(page, EDIT)).toHaveClass(/is-resting/, { timeout: 30_000 });
    // In view, it shows its snapshot.
    await expect(snapshotFrame(page, 7)).toHaveCount(1);
    await page.keyboard.press('Shift+Digit1');
    await goClose(page);
    await expect(snapshotFrame(page, 7)).toHaveCount(0, { timeout: 20_000 });
    // The light one beside it, as far away, keeps its frame.
    await expect(snapshotFrame(page, EDIT)).toHaveCount(1);
    // It's still on the board, resting, its size what it was.
    await expect(target).toHaveClass(/is-resting/);
    const [first, far] = [await device(page, 0).boundingBox(), await target.boundingBox()];
    expect(far?.width).toBeCloseTo(first?.width ?? 0, 0);
    expect(far?.height).toBeCloseTo(first?.height ?? 0, 0);

    // The whole board again: its snapshot is back, and pointing at it wakes it as ever.
    await page.keyboard.press('Shift+Digit1');
    await expect(snapshotFrame(page, 7)).toHaveCount(1);
    await expect(snapshotFrame(page, 7).contentFrame().locator('h1')).toHaveText('Resting fixture');
    await target.hover();
    await expect(target).not.toHaveClass(/is-resting/);
    await expect(snapshot(page, 7)).toHaveCount(0, { timeout: 20_000 });
    await expect(live(page, 7).contentFrame().locator('h1')).toHaveText('Resting fixture');
  } finally {
    pages['/'] = light;
  }
});

/** A page whose saved copy is small but has thousands of elements. */
const crowded = (title: string) => body(title, '<i></i>'.repeat(3000));

test('a resting screen far from view with a page of many elements has no frame for it, though it saves small', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const light = pages['/'];
  try {
    pages['/'] = crowded('Resting fixture');
    await openBoard(page);
    const listedOf = async () => {
      const { snapshots } = await (await page.request.get('/__canvas/api/snapshots')).json();
      return (snapshots as { page: string; size?: number; elements?: number }[]).find((s) => s.page === '/');
    };
    // This page's own snapshot, not the heavy one an earlier flow left of it.
    await expect.poll(async () => (await listedOf())?.elements ?? 0, { timeout: 30_000 }).toBeGreaterThan(3000);
    expect((await listedOf())?.size).toBeLessThan(500_000);
    await expect(device(page, 7)).toHaveClass(/is-resting/, { timeout: 30_000 });
    await expect(device(page, EDIT)).toHaveClass(/is-resting/, { timeout: 30_000 });
    await expect(snapshotFrame(page, 7)).toHaveCount(1);
    await goClose(page);
    await expect(snapshotFrame(page, 7)).toHaveCount(0, { timeout: 20_000 });
    // The light page beside it, as far away, keeps its frame.
    await expect(snapshotFrame(page, EDIT)).toHaveCount(1);
    await page.keyboard.press('Shift+Digit1');
    await expect(snapshotFrame(page, 7)).toHaveCount(1);
    await expect(snapshotFrame(page, 7).contentFrame().locator('h1')).toHaveText('Resting fixture');
  } finally {
    pages['/'] = light;
  }
});

/**
 * Delete every thread, over a connection of its own: the page's, idle for the five seconds a far frame takes to go, is
 * being closed by the server just as it would be used again.
 */
async function deleteThreads() {
  const api = await request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN } });
  const { threads } = await api.get('/__canvas/api/comments').then((r) => r.json());
  for (const t of threads) await api.post('/__canvas/api/comments/delete', { data: { id: t.id } });
  await api.dispose();
}

test('a far heavy screen with a comment on its page keeps its frame, so the comment can be gone to', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const [home, edit] = [pages['/'], pages['/edit']];
  const thread = { ...headingThread, anchor: { ...headingThread.anchor, page: '/edit', text: 'Edit target' } };
  try {
    pages['/'] = heavy('Resting fixture');
    pages['/edit'] = heavy('Edit target');
    expect((await page.request.post('/__canvas/api/comments', { data: thread })).ok()).toBe(true);
    await openBoard(page);
    await heavyCopyKept(page, '/');
    await heavyCopyKept(page, '/edit');
    await expect(device(page, EDIT)).toHaveClass(/is-resting/, { timeout: 30_000 });
    await expect(device(page, 7)).toHaveClass(/is-resting/, { timeout: 30_000 });
    await goClose(page);
    // The one with nothing on it has let its frame go.
    await expect(snapshotFrame(page, 7)).toHaveCount(0, { timeout: 20_000 });
    await expect(snapshotFrame(page, EDIT)).toHaveCount(1);
    await expect.poll(() => pinsOn(page, EDIT), { timeout: 20_000 }).toHaveLength(1);

    await showComments(page);
    await page.getByText('Heading is too small').first().click();
    await expect(device(page, EDIT)).toBeInViewport();
  } finally {
    pages['/'] = home;
    pages['/edit'] = edit;
    await deleteThreads();
  }
});

// Every MCP tool that asks a screen about its page does so of a resting one too: it is woken and the question waits.
// The list: propose_variant, suggest_edits and draw_line (all ask `describe` of the element), set_status with a selector
// (its marker is followed in the page) and screenshot_page with as_seen (which takes the resting screen's own snapshot).

/** An MCP client on the canvas. */
async function connectClaude() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${CANVAS}/__canvas/mcp`)));
  return claude;
}

/** Close the client, clearing the status a tool leaves on the canvas: a screen Claude is in doesn't rest. */
async function leave(claude: Awaited<ReturnType<typeof connectClaude>>) {
  await claude.callTool({ name: 'set_status', arguments: { text: '' } });
  await claude.close();
}

/** What a tool said, and whether it was an error. */
async function callTool(claude: Awaited<ReturnType<typeof connectClaude>>, name: string, args: object) {
  const r = await claude.callTool({ name, arguments: args as Record<string, unknown> });
  const said = (r.content as { text?: string }[]).map((c) => c.text ?? '').join(' ');
  return { said, failed: r.isError === true };
}

/** The board, open, with /edit resting and its snapshot there to be read. */
async function openWithEditResting(page: Page) {
  await openBoard(page);
  await expect(device(page, EDIT)).toHaveClass(/is-resting/, { timeout: 30_000 });
  await expect(snapshot(page, EDIT)).toHaveClass(/is-reading/, { timeout: 20_000 });
}

/** Put the board back as this file wrote it, with its page closed so that it can't save over it. */
async function restoreBoard(page: Page) {
  const board = await fs.readFile(path.join(project, '.canvas', 'board.json'), 'utf8').then(JSON.parse);
  await page.close();
  const api = await request.newContext({ baseURL: ORIGIN, extraHTTPHeaders: { origin: ORIGIN } });
  const frames = board.frames.filter((f: { id: string }) => f.id.startsWith('f_rest'));
  await api.post('/__canvas/api/board/saved', { data: { ...board, frames, connectors: [], force: true } });
  await api.dispose();
}

test('draw_line finds its element on a resting screen', async ({ page }) => {
  test.setTimeout(120_000);
  await openWithEditResting(page);
  const claude = await connectClaude();
  const drawn = await callTool(claude, 'draw_line', {
    from: { page: '/edit', selector: 'h1.title' },
    to: { page: '/arrive' },
  });
  expect(drawn).toMatchObject({ failed: false });
  const { id } = JSON.parse(drawn.said) as { id: string };
  expect(await callTool(claude, 'remove_line', { id })).toMatchObject({ failed: false });
  await leave(claude);
});

test('set_status puts its marker on an element of a resting screen, which wakes', async ({ page }) => {
  test.setTimeout(120_000);
  await openWithEditResting(page);
  const claude = await connectClaude();
  await callTool(claude, 'set_status', { text: 'Looking', page: '/edit', selector: 'h1.title' });
  await expect(device(page, EDIT)).not.toHaveClass(/is-resting/, { timeout: 20_000 });
  await expect(snapshot(page, EDIT)).toHaveCount(0, { timeout: 20_000 });
  await expect(page.locator('.agent-marker')).toHaveCount(1);
  await leave(claude);
});

test('suggest_edits previews on a resting screen', async ({ page }) => {
  test.setTimeout(120_000);
  const thread = { ...headingThread, anchor: { ...headingThread.anchor, page: '/edit', text: 'Edit target' } };
  const created = await page.request.post('/__canvas/api/comments', { data: thread });
  const { id } = ((await created.json()) as { thread: { id: string } }).thread;
  try {
    await openWithEditResting(page);
    const claude = await connectClaude();
    const said = await callTool(claude, 'suggest_edits', {
      id,
      changes: [{ selector: 'h1.title', prop: 'font-size', value: '30px' }],
      note: 'Bigger',
    });
    expect(said).toMatchObject({ failed: false });
    await leave(claude);
    await expect(live(page, EDIT).contentFrame().locator('h1')).toHaveCSS('font-size', '30px');
    await discardEdit(page);
  } finally {
    await deleteThreads();
  }
});

test('screenshot_page as_seen answers for a resting screen with its snapshot', async ({ page }) => {
  test.setTimeout(120_000);
  await openWithEditResting(page);
  const claude = await connectClaude();
  const shot = await callTool(claude, 'screenshot_page', { page: '/edit', device: 'Mobile', as_seen: true });
  expect(shot).toMatchObject({ failed: false });
  expect(shot.said).toMatch(/saved copy|taken/i);
  await leave(claude);
});

test('a line dragged from an element of a resting screen wakes it and lands on the element', async ({ page }) => {
  test.setTimeout(120_000);
  await openWithEditResting(page);
  const from = await device(page, EDIT).boundingBox();
  const to = await device(page, 0).boundingBox();
  if (!from || !to) throw new Error('the screens are not on the board');
  await page.keyboard.press('l');
  // In from every edge by more than the band that means the whole screen: over the page's low block.
  await page.mouse.move(from.x + from.width / 2, from.y + 40);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + 3, { steps: 6 });
  await page.mouse.up();
  const saved = async () => (await (await page.request.get('/__canvas/api/board/saved')).json()).connectors ?? [];
  await expect
    .poll(async () => (await saved())[0]?.from?.element?.selector ?? '', { timeout: 20_000 })
    .toContain('low');
  await restoreBoard(page);
});

test('propose_variant reads the element of a resting screen', async ({ page }) => {
  test.setTimeout(120_000);
  await openWithEditResting(page);
  const claude = await connectClaude();
  const said = await callTool(claude, 'propose_variant', {
    screen: '/edit',
    name: 'Bigger',
    changes: [{ selector: 'h1.title', prop: 'font-size', value: '30px' }],
  });
  await leave(claude);
  expect(said).toMatchObject({ failed: false });
  expect(said.said).not.toContain('h1.title');
  await expect(page.locator('.edit-target')).toHaveCount(1);
  await discardEdit(page);
  await restoreBoard(page);
});
