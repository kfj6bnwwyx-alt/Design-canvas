import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// Last-seen snapshots (SPEC.md): a canvas of its own, in front of a small site this file serves and stops, with its
// .canvas/ in a folder of its own. The site's page has a stylesheet, a picture, a field and a script that adds to it.

const SITE_PORT = 5262;
const CANVAS = 4562;
const DRAFTS = `http://localhost:${CANVAS + 2}`;
const LEAK_PORT = 5263;

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PAGE = `<!doctype html><html><head><title>Snap</title><link rel="stylesheet" href="/style.css"></head>
<body><h1 class="title">Last seen fixture</h1><img id="logo" src="/logo.png" width="40" height="40">
<input id="q" value="shoes" placeholder="Search"><input id="pw" type="password" value="hunter2">
<input id="go" type="submit" value="Search now"><p id="by" data-author="ann">By Ann</p><script>document.body.insertAdjacentHTML('beforeend', '<p id="made">Made by a script</p>');</script>
</body></html>`;

/** A component's page: everything it shows is in an open shadow root. */
const SHADOW = `<!doctype html><title>Lit-like</title><my-app></my-app><script>
customElements.define('my-app', class extends HTMLElement { constructor() { super();
  this.attachShadow({ mode: 'open' }).innerHTML = '<h1>Orders</h1><p>Shadow content: 12 open orders</p>'; } });
</script>`;
/** A short page with a modal open over it, as one with a dialog open when the app goes down. */
const DIALOG = `<!doctype html><title>Dialog</title><style>
body { margin: 0; } .backdrop { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.4); }
.modal { background: #fff; max-height: 60vh; overflow: auto; width: 300px; }</style>
<h1>Short page</h1><div class="backdrop"><div class="modal">${'<p>Line</p>'.repeat(40)}</div></div>`;
/** A single-page app: any route gets its shell, unknown ones as a 404; it routes to its orders in the page. */
const SPA = `<!doctype html><title>App</title><h1 id="route">Not found</h1><script>
setTimeout(() => { history.pushState(null, '', '/app/orders'); document.getElementById('route').textContent = 'Your orders'; }, 300);
</script>`;
/**
 * A page that takes a while to arrive: six blocks an observer reveals (a snapshot has no script, so one never revealed
 * stays hidden for good), a count run from frames for 2.4 s that marks itself done, and a loop that never ends.
 */
const ARRIVING = `<!doctype html><title>Arriving</title><style>
.r { opacity: 0; transition: opacity .9s; } .r.is-in { opacity: 1; } .tall { height: 1200px; }</style>
<h1>Arriving</h1><p id="count">0</p><p id="loop">0</p><div id="rs"></div><div class="tall"></div><script>
const host = document.getElementById('rs');
for (let i = 0; i < 6; i++) { const p = document.createElement('p'); p.className = 'r'; p.textContent = 'Block ' + i; p.style.transitionDelay = (i * 0.45) + 's'; host.append(p); }
const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } });
for (const p of host.children) io.observe(p);
const begin = performance.now(), count = document.getElementById('count');
const step = (now) => { const d = Math.min(1, (now - begin) / 2400); count.textContent = String(Math.round(d * 100)); if (d < 1) requestAnimationFrame(step); else count.dataset.done = '1'; };
requestAnimationFrame(step);
let n = 0; const loop = () => { document.getElementById('loop').textContent = String(++n); requestAnimationFrame(loop); };
requestAnimationFrame(loop);
</script>`;
/** A page of links: to another page of the app that has a snapshot, to one that has none, and to another site. */
const LINKS = `<!doctype html><title>Links</title><h1>Links page</h1>
<p><a id="to-shadow" href="/shadow">Shadow</a> <a id="nowhere" href="/not-seen">Nowhere</a> <a id="out" href="https://example.com/x">Out</a></p>`;
/** A single-page app someone stays in: its button takes it to its orders, in the page, where there is a field. */
const STAY = `<!doctype html><title>Stay</title><h1>Home</h1><button id="go">Orders</button><script>
document.getElementById('go').onclick = () => { history.pushState(null, '', '/stay/orders');
  document.body.innerHTML = '<h1>Your orders</h1><input id="note">'; };
</script>`;
/** A page with no requests of its own, whose list grows: nothing but what it says tells it from an error. */
const FEED =
  '<!doctype html><title>Feed</title><header><h1>Town feed</h1></header><main><h2>Latest posts</h2><ul id="posts"><li>First post</li></ul></main>';
/** A page that answers 200 whether it works or shows its own error state, as one whose backend says no in a 200. */
const ERROR_STATES: Record<string, string> = {
  '/boundary': '<h2>Unexpected Application Error!</h2><h3><i>Cannot read properties of undefined</i></h3>',
  '/banner': '<h1>Stock</h1><div data-canvas-error>The stock service is not answering.</div>',
};
/** Which of those pages are showing their error now. */
const brokenStates = new Set<string>();
/** A not-found page someone designed, served as the 404 it is. */
const NOT_FOUND = '<!doctype html><title>Lost</title><h1>Lost? Here is the way home</h1>';

const files: Record<string, [string, string | Buffer]> = {
  '/': ['text/html; charset=utf-8', PAGE],
  '/shadow': ['text/html; charset=utf-8', SHADOW],
  '/dialog': ['text/html; charset=utf-8', DIALOG],
  '/arrive': ['text/html; charset=utf-8', ARRIVING],
  '/links': ['text/html; charset=utf-8', LINKS],
  '/feed': ['text/html; charset=utf-8', FEED],
  '/stay': ['text/html; charset=utf-8', STAY],
  '/stay/orders': ['text/html; charset=utf-8', STAY],
  '/login': ['text/html; charset=utf-8', '<!doctype html><title>Login</title><h1>Please sign in</h1>'],
  '/style.css': ['text/css', '.title { color: rgb(200, 0, 0); }'],
  '/logo.png': ['image/png', PNG],
};

let site: http.Server | null = null;
/** What `/edited` shows: changed in its source, then reloaded, as someone editing does. */
let edited = 'First version';
/** The site answers its page with a server error, as one whose code broke while it's still up. */
let failing = false;
let leaks: string[] = [];
let leakServer: http.Server;
let canvas: ChildProcess;
let project: string;

/** The pages that change while the site runs, as they are now, or null: the edited one and the error states. */
function changingPage(pathname: string): string | null {
  if (pathname === '/edited') return `<!doctype html><h1>${edited}</h1>`;
  if (!ERROR_STATES[pathname]) return null;
  const body = brokenStates.has(pathname) ? ERROR_STATES[pathname] : '<h1>Stock</h1><p>12 lamps in stock</p>';
  return `<!doctype html><title>Stock</title>${body}`;
}

function startSite(): Promise<void> {
  site = http.createServer((req, res) => {
    const pathname = new URL(req.url ?? '/', 'http://x').pathname;
    const file = files[pathname];
    const now = changingPage(pathname);
    if (now) return res.writeHead(200, { 'content-type': 'text/html' }).end(now);
    if (pathname === '/account') return res.writeHead(302, { location: '/login' }).end();
    if (pathname === '/nope') return res.writeHead(404, { 'content-type': 'text/html' }).end(NOT_FOUND);
    if (pathname.startsWith('/app/')) return res.writeHead(404, { 'content-type': 'text/html' }).end(SPA);
    if (!file) return res.writeHead(404).end();
    if (failing && req.url === '/')
      return res.writeHead(500, { 'content-type': 'text/html' }).end('<h1>Internal Server Error</h1>');
    res.writeHead(200, { 'content-type': file[0] }).end(file[1]);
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
  // Not in the system's temporary folder, whose notice would lie over the page these flows click in.
  const projects = path.resolve('node_modules/.canvas-e2e');
  await fs.mkdir(projects, { recursive: true });
  project = await fs.mkdtemp(path.join(projects, 'snapshots-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  leakServer = http.createServer((req, res) => {
    leaks.push(req.url ?? '');
    res.end();
  });
  await new Promise<void>((resolve) => leakServer.listen(LEAK_PORT, '127.0.0.1', resolve));
  await startSite();
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE_PORT}`, '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await waitFor(`http://localhost:${CANVAS}/__canvas/`);
});

test.afterAll(async () => {
  canvas?.kill();
  await stopSite();
  leakServer?.close();
  await fs.rm(project, { recursive: true, force: true });
});

/** A picture of the board for the review page, only when CANVAS_SHOTS names a folder. */
async function shoot(page: import('@playwright/test').Page, name: string) {
  if (process.env.CANVAS_SHOTS) await page.screenshot({ path: path.join(process.env.CANVAS_SHOTS, `${name}.png`) });
}

/**
 * A click on a link in a snapshot, where the person's pointer is: Playwright's own click on an element in a frame the
 * board has zoomed mis-aims (it adds the frame's offset and leaves out its scale), so the point is worked out here.
 */
async function clickLink(
  page: import('@playwright/test').Page,
  screen: import('@playwright/test').Locator,
  link: import('@playwright/test').Locator,
) {
  const inside = await link.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  const box = await screen.locator('.device-snapshot iframe').evaluate((f) => {
    const r = f.getBoundingClientRect();
    return { left: r.left, top: r.top, scale: r.width / (f as HTMLIFrameElement).clientWidth };
  });
  await page.mouse.click(box.left + inside.x * box.scale, box.top + inside.y * box.scale);
}

const listed = async (request: import('@playwright/test').APIRequestContext) =>
  (await (await request.get('/__canvas/api/snapshots')).json()).snapshots as {
    id: string;
    page: string;
    width: number;
    takenAt: number;
  }[];

test('a board opened with the app down shows each screen as last seen, and goes live when the app is back', async ({
  page,
  request,
}) => {
  test.setTimeout(60_000);
  await page.goto('/__canvas/');
  const screens = page.locator('.device');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await live.locator('#q').fill('red shoes');
  // Off the screen, so it isn't in use.
  await page.mouse.move(5, 450);
  const count = await screens.count();
  await expect.poll(async () => (await listed(request)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  expect(await fs.readFile(path.join(project, '.canvas/.gitignore'), 'utf8')).toMatch(/^snapshots\/$/m);

  await stopSite();
  await page.reload();
  const shots = page.locator('.device-snapshot');
  await expect(shots).toHaveCount(count);
  const tag = page.locator('.device').first().locator('.device-snapshot-tag');
  await expect(tag).toHaveText(/^Last seen .*, app not running$/);
  // It sits below the screen, so the page's top, where its headline is, stays uncovered.
  const [tagBox, screenBox] = await Promise.all([tag.boundingBox(), page.locator('.device').first().boundingBox()]);
  if (!tagBox || !screenBox) throw new Error('no boxes');
  expect(tagBox.y).toBeGreaterThanOrEqual(screenBox.y + screenBox.height);
  const shot = shots.first().locator('iframe').contentFrame();
  await expect(shot.locator('h1')).toHaveText('Last seen fixture');
  await expect(shot.locator('h1')).toHaveCSS('color', 'rgb(200, 0, 0)');
  await expect(shot.locator('#made')).toHaveText('Made by a script');
  // Fields are empty, whatever the markup or the person put in them; a button keeps its label.
  await expect(shot.locator('#q')).toHaveValue('');
  await expect(shot.locator('#q')).toHaveAttribute('placeholder', 'Search');
  await expect(shot.locator('#pw')).toHaveValue('');
  await expect(shot.locator('#go')).toHaveValue('Search now');
  await expect(shot.locator('[data-author="ann"]')).toHaveText('By Ann');
  await expect(shot.locator('#logo')).toHaveAttribute('src', /^data:image\/png;base64,/);
  // The script that made #made didn't run again: one paragraph, not two.
  await expect(shot.locator('p#made')).toHaveCount(1);
  await expect(page.locator('.app-down').filter({ hasText: "isn't running" })).toBeVisible();

  await startSite();
  await expect(shots).toHaveCount(0, { timeout: 15_000 });
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
});

test('says layers need the app running while the app is down', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/__canvas/');
  await expect(page.locator('.device > iframe').first().contentFrame().locator('h1')).toHaveText('Last seen fixture');
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('tab', { name: 'Layers' }).click();
  await expect(page.getByRole('treeitem').first()).toBeVisible();

  await stopSite();
  const says = page.getByRole('region', { name: 'Outline' }).getByText('Layers need the app running');
  await expect(says).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('tree')).toHaveCount(0);

  await startSite();
  await expect(says).toHaveCount(0, { timeout: 20_000 });
  await expect(page.getByRole('treeitem').first()).toBeVisible({ timeout: 20_000 });
});

test('with the app down, an element on a snapshot is selected and read, commented on, and carried to the live page', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await page.mouse.move(5, 450);
  await expect.poll(async () => (await listed(request)).length, { timeout: 20_000 }).toBeGreaterThan(0);

  await stopSite();
  await page.reload();
  const shot = page.locator('.device-snapshot').first();
  // Its inspector answers, and the board hands it the pointer.
  await expect(shot).toHaveClass(/is-reading/, { timeout: 20_000 });
  const frame = shot.locator('iframe').contentFrame();

  // Comment: a click on the element pins to it, as on a live page, and the snapshot never changes.
  await page.keyboard.press('c');
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'true');
  await frame.locator('h1').click();
  const box = page.getByRole('textbox', { name: 'Comment' });
  await box.fill('Make this heading bolder');
  await box.press('ControlOrMeta+Enter');
  await expect(box).toHaveCount(0);
  const pins = page.locator('.comment-pin[data-thread]');
  await expect(pins).toHaveCount(1);
  const { threads } = await request.get('/__canvas/api/comments').then((r) => r.json());
  // Anchored to the page the screen shows, not to where the snapshot is served.
  expect(threads).toHaveLength(1);
  expect(threads[0].anchor).toMatchObject({
    kind: 'element',
    page: '/',
    selector: expect.stringContaining('h1'),
    text: 'Last seen fixture',
  });

  // Select: the panel reads the element's values, with nothing to change them by, and says why.
  await page.keyboard.press('v');
  await frame.locator('h1').click();
  await expect(page.locator('.sel-name')).toContainText('h1');
  await expect(page.locator('.sel-readonly')).toContainText('Last-seen snapshot');
  await expect(page.locator('fieldset.sel-fields')).toHaveJSProperty('disabled', true);
  // The edits' own switch: Activity keeps one of its own in the panel's foot, collapsed.
  await expect(page.locator('.scope[aria-label="Edits apply to"]')).toHaveCount(0);
  await expect(page.locator('.field[title="font-size"] input')).toHaveValue(/\d/);
  // A disabled field takes no key: nothing is edited.
  await expect(page.locator('.field[title="font-size"] input')).toBeDisabled();

  // The app is back: the live page takes over, with the same element selected and the pin on it.
  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 20_000 });
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await expect(page.locator('.sel-name')).toContainText('h1');
  await expect(page.locator('.sel-readonly')).toHaveCount(0);
  await expect(page.locator('fieldset.sel-fields')).toHaveJSProperty('disabled', false);
  await expect(pins).toHaveCount(1);
  const h1 = await live.locator('h1').boundingBox();
  const pin = await pins.first().boundingBox();
  if (!h1 || !pin) throw new Error('the heading or its pin is not on screen');
  expect(pin.x).toBeLessThan(h1.x + h1.width);
  expect(pin.x + pin.width).toBeGreaterThan(h1.x);
  expect(pin.y).toBeLessThan(h1.y + h1.height);
  expect(pin.y + pin.height).toBeGreaterThan(h1.y);
  await request.post('/__canvas/api/comments/delete', { data: { id: threads[0].id } });
});

test('a press the instant a snapshot can be read still picks, as Chrome drops one on a frame only just drawn', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await page.mouse.move(5, 450);
  await expect.poll(async () => (await listed(request)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  // Where the heading is on the board: the snapshot takes the same place once the board is open again.
  const heading = await live.locator('h1').boundingBox();
  if (!heading) throw new Error('the heading is not on screen');

  await stopSite();
  await page.reload();
  // Armed before the snapshot can be read, so the press is the first thing that happens once it can: its page was drawn
  // a few ms ago, which is when Chrome loses a press (SPEC.md, "Last-seen snapshots"). The board tells the page.
  const readable = page
    .locator('.device-snapshot')
    .first()
    .evaluate(
      (el) =>
        new Promise<void>((resolve) => {
          const observer = new MutationObserver(() => {
            if (!el.classList.contains('is-reading')) return;
            observer.disconnect();
            resolve();
          });
          observer.observe(el, { attributes: true, attributeFilter: ['class'] });
          if (el.classList.contains('is-reading')) resolve();
        }),
      undefined,
      { timeout: 20_000 },
    );
  await readable;
  await page.mouse.click(heading.x + heading.width / 2, heading.y + heading.height / 2);
  await expect(page.locator('.sel-name')).toContainText('h1');
  await expect(page.locator('.sel-readonly')).toContainText('Last-seen snapshot');

  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 20_000 });
});

test('a press while a newer snapshot of the page is replacing the one on screen still picks, and the pick is kept', async ({
  page,
  request,
}) => {
  test.setTimeout(90_000);
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await page.mouse.move(5, 450);
  await expect.poll(async () => (await listed(request)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const heading = await live.locator('h1').boundingBox();
  if (!heading) throw new Error('the heading is not on screen');

  const [kept] = (await listed(request)).filter((s) => s.page === '/').sort((a, b) => b.takenAt - a.takenAt);
  // A newer one is kept while the app is up (it isn't while it's down), and the board is told of it only later.
  const before = await (await request.get('/__canvas/api/snapshots')).text();
  const put = await request.put('/__canvas/api/snapshots', {
    data: {
      page: '/',
      width: kept.width,
      html: '<!doctype html><h1>Newer fixture</h1>',
      scrollY: 0,
      leftOut: ['.nothing-here'],
    },
  });
  expect(put.ok()).toBe(true);
  let told = false;
  await page.route('**/__canvas/api/snapshots', (route) =>
    told || route.request().method() !== 'GET'
      ? route.fallback()
      : route.fulfill({ contentType: 'application/json', body: before }),
  );

  await stopSite();
  await page.reload();
  const shot = page.locator('.device-snapshot').first();
  await expect(shot).toHaveClass(/is-reading/, { timeout: 20_000 });
  // The newer one's page is held on its way, so the press is made while it replaces the one on screen.
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let asked = () => {};
  const askedFor = new Promise<void>((resolve) => {
    asked = resolve;
  });
  const old = await shot.locator('iframe').getAttribute('src');
  await page.route(
    (url) => url.href.includes('/__canvas-snapshot/') && url.href !== old?.split('#')[0],
    async (route) => {
      asked();
      await held;
      await route.continue();
    },
  );
  // The board reads the list again when the project's setting of what to leave out changes.
  told = true;
  const setting = path.join(project, '.canvas/private.json');
  await fs.writeFile(setting, JSON.stringify({ selectors: ['.nothing-here'] }));
  try {
    await askedFor;
    await page.mouse.click(heading.x + heading.width / 2, heading.y + heading.height / 2);
    await expect(page.locator('.sel-name')).toContainText('h1');
    release();
    // The newer one takes its place, and what was picked is picked on it.
    await expect(shot.locator('iframe')).toHaveCount(1);
    await expect(shot.locator('iframe').contentFrame().locator('h1')).toHaveText('Newer fixture');
    await expect(page.locator('.sel-name')).toContainText('h1');
    await expect(page.locator('.sel-readonly')).toContainText('Last-seen snapshot');
  } finally {
    release();
    await fs.rm(setting, { force: true });
  }

  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 20_000 });
});

test('a page left open while the app was down keeps being kept once the app is back, without reloading', async ({
  page,
  request,
}) => {
  // The first snapshot of a page, then the next at least a minute later.
  test.setTimeout(150_000);
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await page.mouse.move(5, 450);
  const takenAt = async () => Math.max(0, ...(await listed(request)).map((s) => s.takenAt));
  await expect.poll(takenAt, { timeout: 20_000 }).toBeGreaterThan(0);
  // Marks this page, so a reload would show: in a script's variable, since a change to the page itself just before the
  // app goes down would rightly count as what the outage did.
  await live.locator('body').evaluate(() => {
    (window as unknown as { samePage: boolean }).samePage = true;
  });

  // The snapshot over the screen says the board saw the app go down, and so told the screen to stop.
  await stopSite();
  await expect(page.locator('.device-snapshot').first()).toBeVisible({ timeout: 15_000 });
  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 15_000 });
  expect(await live.locator('body').evaluate(() => (window as unknown as { samePage?: boolean }).samePage)).toBe(true);

  await live.locator('h1').evaluate((h) => {
    h.textContent = 'Changed after the app came back';
  });
  await page.mouse.move(5, 450);
  // Other screens' snapshots come and go too: what counts is that this change was kept.
  const kept = async () => {
    const dir = path.join(project, '.canvas/snapshots');
    const files = (await fs.readdir(dir)).filter((n) => n.endsWith('.html'));
    const pages = await Promise.all(files.map((f) => fs.readFile(path.join(dir, f), 'utf8').catch(() => '')));
    return pages.some((p) => p.includes('Changed after the app came back'));
  };
  await expect.poll(kept, { timeout: 110_000, intervals: [2000] }).toBe(true);
});

test('what a page shows because the app went down never replaces its good snapshot, even once the app is back', async ({
  page,
}) => {
  // Waits for a good snapshot, then longer than a snapshot's interval once the app is back.
  test.setTimeout(260_000);
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await page.mouse.move(5, 450);
  const snapshotTexts = async () => {
    const dir = path.join(project, '.canvas/snapshots');
    const files = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.html'));
    return (await Promise.all(files.map((f) => fs.readFile(path.join(dir, f), 'utf8').catch(() => '')))).join('\n');
  };
  // This page's own good snapshot, not one an earlier test left behind.
  await expect.poll(snapshotTexts, { timeout: 110_000, intervals: [2000] }).toContain('Last seen fixture');

  // The page shows its error at once, before the board can have seen the app go down, and still once it's back.
  await stopSite();
  await live.locator('h1').evaluate((h) => {
    h.textContent = 'Something went wrong';
  });
  await expect(page.locator('.device-snapshot').first()).toBeVisible({ timeout: 15_000 });
  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 15_000 });
  await page.mouse.move(5, 450);
  await page.waitForTimeout(75_000);
  const kept = await snapshotTexts();
  expect(kept).not.toContain('Something went wrong');
  expect(kept).toContain('Last seen fixture');
});

test('a page the app answers with a server error, though up, never replaces its good snapshot', async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
  await page.mouse.move(5, 450);
  const snapshotTexts = async () => {
    const dir = path.join(project, '.canvas/snapshots');
    const names = (await fs.readdir(dir).catch(() => [])).filter((n) => n.endsWith('.html'));
    return (await Promise.all(names.map((f) => fs.readFile(path.join(dir, f), 'utf8').catch(() => '')))).join('\n');
  };
  await expect.poll(snapshotTexts, { timeout: 110_000, intervals: [2000] }).toContain('Last seen fixture');
  // Past the board's once a minute for a screen, so the error page would be sent on.
  await page.waitForTimeout(65_000);
  failing = true;
  try {
    await live.locator('h1').evaluate(() => location.reload());
    await expect(live.locator('h1')).toHaveText('Internal Server Error');
    await page.mouse.move(5, 450);
    await page.waitForTimeout(45_000);
    const kept = await snapshotTexts();
    expect(kept).not.toContain('Internal Server Error');
    expect(kept).toContain('Last seen fixture');
  } finally {
    failing = false;
  }
  // Fixed and reloaded, the page is served well again, and its snapshots go on.
  await live.locator('h1').evaluate(() => location.reload());
  await expect(live.locator('h1')).toHaveText('Last seen fixture');
});

test('a hostile snapshot runs nothing and reaches nothing beyond the drafts’ origin', async ({ page, request }) => {
  const [first] = await listed(request);
  const leak = `http://localhost:${LEAK_PORT}`;
  const hostile = `<!doctype html><html><head>
    <base href="${leak}/base/">
    <meta http-equiv="refresh" content="0;url=${leak}/refresh">
    <link rel="prefetch" href="${leak}/prefetch"><link rel="stylesheet" href="${leak}/style.css">
    <script>document.title = 'ran'; fetch('${leak}/script')</script></head>
    <body onload="document.title = 'ran'"><h1>Hostile</h1>
    <img src="${leak}/img.png"><img src="missing.png" onerror="fetch('${leak}/onerror')">
    <a id="js" href="javascript:fetch('${leak}/js')">js</a><a id="out" href="${leak}/out">out</a>
    <iframe srcdoc="<script>parent.document.title='ran'</script>"></iframe>
    <svg><image href="${leak}/svg.png"/></svg>
    <div style="background:url(${leak}/bg.png)">bg</div>
    <p>${'x'.repeat(200_000)}</p>
    </body></html>`;
  const put = await request.put('/__canvas/api/snapshots', {
    headers: { origin: `http://localhost:${CANVAS}` },
    data: { page: first.page, width: first.width, html: hostile, scrollY: 0 },
  });
  expect(put.ok()).toBe(true);
  // Only while the app answers: once it's down, nothing more is kept.
  await stopSite();
  const late = await request.put('/__canvas/api/snapshots', {
    headers: { origin: `http://localhost:${CANVAS}` },
    data: { page: first.page, width: first.width, html: '<p>broken</p>', scrollY: 0 },
  });
  expect(late.ok()).toBe(false);

  const elsewhere: string[] = [];
  // The browser tries what the policy then blocks, so what counts is what was answered.
  page.on('response', (r) => {
    const { origin } = new URL(r.url());
    if (
      ![`http://localhost:${CANVAS}`, DRAFTS, `http://localhost:${CANVAS + 1}`].includes(origin) &&
      !r.url().startsWith('data:')
    )
      elsewhere.push(r.url());
  });
  leaks = [];
  await page.goto('/__canvas/');
  const shot = page.locator('.device-snapshot iframe').first().contentFrame();
  await expect(shot.locator('h1')).toHaveText('Hostile');
  await shot
    .locator('#out')
    .click({ force: true })
    .catch(() => {});
  await page.waitForTimeout(1500);
  expect(await shot.locator('html').evaluate(() => document.title)).not.toBe('ran');
  expect(await page.title()).not.toBe('ran');
  await expect(shot.locator('h1')).toHaveText('Hostile'); // still there: nothing navigated it away
  expect(leaks).toEqual([]);
  expect(elsewhere).toEqual([]);
});

test("a component's page, a designed not-found page, and a page routed to from a 404 each get their snapshot", async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  if (!site) await startSite();
  const frames = ['/shadow', '/nope', '/app/nope'].map((p, i) => ({
    id: `s${i}`,
    path: p,
    device: 'Laptop',
    x: i * 1500,
    y: 0,
  }));
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await page.mouse.move(5, 450);
  const pages = async () => (await listed(request)).map((s) => s.page).sort();
  await expect
    .poll(pages, { timeout: 110_000, intervals: [2000] })
    .toEqual(expect.arrayContaining(['/app/orders', '/nope', '/shadow']));
  const all = await listed(request);
  const html = async (p: string) =>
    fs.readFile(path.join(project, '.canvas/snapshots', `${all.find((s) => s.page === p)?.id}.html`), 'utf8');
  expect(await html('/shadow')).toContain('Shadow content: 12 open orders');
  expect(await html('/app/orders')).toContain('Your orders');
  expect(all.find((s) => s.page === '/nope')).toMatchObject({ status: 404 });
});

test('a page reloaded soon after its snapshot, and a change inside a shadow root, each end up saved', async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  if (!site) await startSite();
  const frames = ['/edited', '/shadow'].map((p, i) => ({ id: `r${i}`, path: p, device: 'Laptop', x: i * 1500, y: 0 }));
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await page.mouse.move(5, 450);
  const saved = async (p: string) => {
    const one = (await listed(request)).find((s) => s.page === p);
    return one ? fs.readFile(path.join(project, '.canvas/snapshots', `${one.id}.html`), 'utf8') : '';
  };
  await expect.poll(() => saved('/edited'), { timeout: 60_000, intervals: [1000] }).toContain('First version');
  await expect.poll(() => saved('/shadow'), { timeout: 60_000, intervals: [1000] }).toContain('12 open orders');
  // Edited and reloaded within the board's 20 s for a screen: sent once they've passed, not dropped.
  edited = 'Second version';
  const screens = page.locator('.device > iframe');
  await screens
    .nth(0)
    .contentFrame()
    .locator('h1')
    .evaluate(() => location.reload());
  await expect(screens.nth(0).contentFrame().locator('h1')).toHaveText('Second version');
  // A component's data arriving after the first snapshot.
  await screens
    .nth(1)
    .contentFrame()
    .locator('my-app')
    .evaluate((app) => {
      const p = app.shadowRoot?.querySelector('p');
      if (p) p.textContent = 'Shadow content: 13 open orders';
    });
  await page.mouse.move(5, 450);
  await expect.poll(() => saved('/edited'), { timeout: 60_000, intervals: [1000] }).toContain('Second version');
  await expect.poll(() => saved('/shadow'), { timeout: 120_000, intervals: [2000] }).toContain('13 open orders');
});

test("a screen whose page is gone has no dialog open: it isn't left as tall as the dialog made it, under its snapshot", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  if (!site) await startSite();
  const frames = [{ id: 'd0', path: '/dialog', device: 'Laptop', x: 0, y: 0 }];
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await page.mouse.move(5, 450);
  const height = () => page.locator('.device').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  // Grown for the dialog, once it has stayed a moment.
  await expect.poll(height, { timeout: 20_000 }).toBe(800);
  await expect
    .poll(async () => (await listed(request)).some((s) => s.page === '/dialog'), { timeout: 60_000 })
    .toBe(true);

  // The app goes down and the screen goes to its page again: a snapshot of the page is shown, and the dialog's height is gone.
  await stopSite();
  await page.locator('.device-label').click();
  const field = page.getByRole('combobox', { name: 'Page path' });
  await field.fill('/dialog');
  await field.press('Enter');
  await expect(page.locator('.device-snapshot')).toHaveCount(1, { timeout: 20_000 });
  await expect.poll(height).toBeLessThan(400);
  await startSite();
});

test('a screen showing its snapshot because the app stopped, with no reload, is the page height, and tall again with the live page', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  if (!site) await startSite();
  const frames = [{ id: 'd0', path: '/dialog', device: 'Laptop', x: 0, y: 0 }];
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await page.mouse.move(5, 450);
  const height = () => page.locator('.device').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect.poll(height, { timeout: 20_000 }).toBe(800);
  await expect
    .poll(async () => (await listed(request)).some((s) => s.page === '/dialog'), { timeout: 60_000 })
    .toBe(true);

  // The page isn't reloaded, so it keeps its dialog; what's over it is the snapshot, which is as tall as the page.
  await stopSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(1, { timeout: 30_000 });
  await expect.poll(height).toBeLessThan(400);

  // Back: the live page is shown again, with its dialog still open.
  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(height, { timeout: 20_000 }).toBe(800);
});

test('the first snapshot of a page that takes a while to arrive shows it arrived, though a loop on it never ends', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  if (!site) await startSite();
  const frames = [{ id: 'a0', path: '/arrive', device: 'Laptop', x: 0, y: 0 }];
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await page.mouse.move(5, 450);
  const first = async () => {
    const one = (await listed(request)).find((s) => s.page === '/arrive');
    return one ? fs.readFile(path.join(project, '.canvas/snapshots', `${one.id}.html`), 'utf8') : '';
  };
  await expect.poll(first, { timeout: 60_000, intervals: [500] }).toContain('Arriving');
  // Whenever it was taken: the count finished, and every block was revealed (the page's script isn't in the snapshot).
  const html = await first();
  expect(html).toContain('data-done="1"');
  expect(html).toContain('>100<');
  expect(html.match(/class="r is-in"/g)).toHaveLength(6);
});

test('with the app down, a link clicked in Interact on a snapshot goes to that page’s snapshot, and says so where there is none', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  if (!site) await startSite();
  const frames = ['/links', '/shadow'].map((p, i) => ({
    id: `k${i}`,
    path: p,
    device: 'Laptop',
    x: i * 1500,
    y: 0,
  }));
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await page.mouse.move(5, 450);
  await expect
    .poll(async () => (await listed(request)).map((s) => s.page).sort(), { timeout: 110_000, intervals: [2000] })
    .toEqual(expect.arrayContaining(['/links', '/shadow']));

  await stopSite();
  await page.reload();
  const screen = page.locator('[data-canvas-item="frame:k0"]');
  const shot = screen.locator('.device-snapshot');
  await expect(shot).toHaveClass(/is-reading/, { timeout: 30_000 });
  await page.getByRole('radio', { name: 'Interact' }).click();
  const frame = shot.locator('iframe').contentFrame();

  // A link to another site does nothing.
  await clickLink(page, screen, frame.locator('#out'));
  await expect(frame.locator('h1')).toHaveText('Links page');
  await expect(page.getByText(/^No snapshot of/)).toHaveCount(0);
  // A page of the app with no snapshot: the screen stays, and says so.
  await clickLink(page, screen, frame.locator('#nowhere'));
  await expect(page.getByText('No snapshot of /not-seen yet. The app is down.')).toBeVisible();
  await shoot(page, 'link-no-snapshot');
  await expect(frame.locator('h1')).toHaveText('Links page');
  // A page with one: the screen shows it, at the same width (whatever count an earlier flow left in the page's snapshot).
  await clickLink(page, screen, frame.locator('#to-shadow'));
  const there = screen.locator('.device-snapshot iframe').contentFrame();
  await expect(there.getByText(/Shadow content: \d+ open orders/)).toBeVisible({ timeout: 20_000 });
  await shoot(page, 'link-followed-in-snapshot');

  // Back, on the screen's name bar: the page the link was on, and no further back. No step of undo's.
  const back = screen.getByRole('button', { name: 'Back' });
  await expect(back).toHaveAttribute('title', 'Back to /links');
  await expect(page.locator('[data-canvas-item="frame:k1"]').getByRole('button', { name: 'Back' })).toHaveCount(0);
  await back.click();
  await expect(frame.locator('h1')).toHaveText('Links page', { timeout: 20_000 });
  await expect(back).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(frame.locator('h1')).toHaveText('Links page');
  await clickLink(page, screen, frame.locator('#to-shadow'));
  await expect(there.getByText(/Shadow content: \d+ open orders/)).toBeVisible({ timeout: 20_000 });
  await expect(back).toBeVisible();

  // The app is back: the live page of the screen is at the page the link went to.
  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 30_000 });
  await expect(
    screen
      .locator('> iframe')
      .contentFrame()
      .getByText(/Shadow content: \d+ open orders/),
  ).toBeVisible({
    timeout: 30_000,
  });
  // And there is no way back any more: the live page has its own.
  await expect(back).toHaveCount(0);
});

test('a page reached and stayed on in Interact is kept while it is left still, and shows once the app stops', async ({
  page,
  request,
}) => {
  test.setTimeout(150_000);
  if (!site) await startSite();
  const frames = [{ id: 's0', path: '/stay', device: 'Laptop', x: 0, y: 0 }];
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  const screen = page.locator('[data-canvas-item="frame:s0"]');
  const live = screen.locator('> iframe').contentFrame();
  await expect(live.locator('h1')).toHaveText('Home');
  await page.getByRole('radio', { name: 'Interact' }).click();
  const pressIn = async (selector: string) => {
    const at = await live.locator(selector).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const box = await screen.locator('> iframe').evaluate((f) => {
      const r = f.getBoundingClientRect();
      return { left: r.left, top: r.top, scale: r.width / (f as HTMLIFrameElement).clientWidth };
    });
    await page.mouse.click(box.left + at.x * box.scale, box.top + at.y * box.scale);
  };
  await pressIn('#go');
  await expect(live.locator('h1')).toHaveText('Your orders');
  // A note half written, the pointer over the page and the focus in it from here on: it never stops being in use.
  await pressIn('#note');
  await page.keyboard.type('Call Ann');
  await expect(live.locator('#note')).toHaveValue('Call Ann');
  await expect
    .poll(async () => (await listed(request)).map((s) => s.page), { timeout: 60_000, intervals: [1000] })
    .toContain('/stay/orders');
  const kept = (await listed(request)).find((s) => s.page === '/stay/orders');
  const html = await fs.readFile(path.join(project, '.canvas/snapshots', `${kept?.id}.html`), 'utf8');
  expect(html).not.toContain('Call Ann');

  await stopSite();
  const seen = screen.locator('.device-snapshot iframe').contentFrame();
  await expect(seen.locator('h1')).toHaveText('Your orders', { timeout: 30_000 });
  await expect(seen.locator('#note')).toHaveValue('');
  await shoot(page, 'route-kept-in-interact');
  await startSite();
});

test('screenshot_page as_seen pictures the saved snapshot with no network, and a page behind a login says as_seen exists', async ({
  request,
}) => {
  test.setTimeout(120_000);
  if (!site) await startSite();
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${CANVAS}/__canvas/mcp`)));
  type Part = { type: string; text?: string; data?: string };
  const call = async (args: Record<string, unknown>) => {
    const r = await claude.callTool({ name: 'screenshot_page', arguments: args });
    return { error: !!r.isError, parts: r.content as Part[] };
  };

  // Logged out, a page behind a login ends at the login: the picture is of that, and the answer says as_seen exists.
  const out = await call({ page: '/account' });
  expect(out.error).toBe(false);
  expect(out.parts.find((p) => p.type === 'text')?.text).toMatch(/\/login.*as_seen/s);
  // A page that is where it was asked for says nothing of the kind.
  expect((await call({ page: '/' })).parts.some((p) => p.type === 'text')).toBe(false);

  // A saved copy of the page as the person saw it, signed in: markup that fetches and runs what it can.
  const leak = `http://localhost:${LEAK_PORT}`;
  const html = `<!doctype html><title>Account</title><h1>Signed in as Ann</h1><img src="${leak}/img.png">
    <div style="background:url(${leak}/bg.png)">bg</div><script>fetch('${leak}/script')</script>`;
  const put = await request.put('/__canvas/api/snapshots', {
    headers: { origin: `http://localhost:${CANVAS}` },
    data: { page: '/account', width: 1280, html, scrollY: 0 },
  });
  expect(put.ok()).toBe(true);
  leaks = [];
  const seen = await call({ page: '/account', as_seen: true });
  expect(seen.error).toBe(false);
  expect(seen.parts.find((p) => p.type === 'image')?.data?.length).toBeGreaterThan(100);
  const picture = seen.parts.find((p) => p.type === 'image')?.data;
  if (process.env.CANVAS_SHOTS && picture)
    await fs.writeFile(path.join(process.env.CANVAS_SHOTS, 'as-seen-picture.png'), Buffer.from(picture, 'base64'));
  expect(seen.parts.find((p) => p.type === 'text')?.text).toMatch(/saved copy of \/account.*taken \d{4}-/s);
  expect(leaks).toEqual([]);

  // Nothing is kept for a page never seen, and a draft has none.
  expect((await call({ page: '/never-seen', as_seen: true })).error).toBe(true);
  expect((await call({ page: '/__canvas-draft/home', as_seen: true })).error).toBe(true);
  await claude.close();
});

test('a page with no requests that grew while the app was down is kept again without a reload, as it says the same', async ({
  page,
  request,
}) => {
  test.setTimeout(260_000);
  if (!site) await startSite();
  const frames = [{ id: 'g0', path: '/feed', device: 'Laptop', x: 0, y: 0 }];
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Town feed');
  await page.mouse.move(5, 450);
  const saved = async () => {
    const one = (await listed(request)).find((s) => s.page === '/feed');
    return one ? fs.readFile(path.join(project, '.canvas/snapshots', `${one.id}.html`), 'utf8') : '';
  };
  await expect.poll(saved, { timeout: 60_000, intervals: [1000] }).toContain('First post');

  await stopSite();
  await expect(page.locator('.device-snapshot').first()).toBeVisible({ timeout: 15_000 });
  // Words of this run's own, so that a snapshot an earlier run kept can't pass for this one's.
  const late = `A post that came in meanwhile, at ${Date.now()}`;
  await live.locator('#posts').evaluate((list, post) => {
    list.insertAdjacentHTML('beforeend', `<li>${post}</li>`.repeat(40));
  }, late);
  await startSite();
  await expect(page.locator('.device-snapshot')).toHaveCount(0, { timeout: 15_000 });
  await page.mouse.move(5, 450);
  await expect.poll(saved, { timeout: 150_000, intervals: [2000] }).toContain(late);
});

test("a page showing its own error state, served as a success, isn't kept over its good snapshot", async ({
  page,
  request,
}) => {
  test.setTimeout(240_000);
  if (!site) await startSite();
  brokenStates.clear();
  const paths = Object.keys(ERROR_STATES);
  const frames = paths.map((p, i) => ({ id: `e${i}`, path: p, device: 'Laptop', x: i * 1500, y: 0 }));
  await request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await page.mouse.move(5, 450);
  const saved = async (p: string) => {
    const one = (await listed(request)).find((s) => s.page === p);
    return one ? fs.readFile(path.join(project, '.canvas/snapshots', `${one.id}.html`), 'utf8') : '';
  };
  for (const p of paths)
    await expect.poll(() => saved(p), { timeout: 110_000, intervals: [1000] }).toContain('12 lamps');

  for (const p of paths) brokenStates.add(p);
  const screens = page.locator('.device > iframe');
  for (const i of paths.keys()) {
    const live = screens.nth(i).contentFrame();
    await live.locator('h1').evaluate(() => location.reload());
    await expect(live.locator('h1, h2').first()).toBeVisible();
    await expect(live.locator('p')).toHaveCount(0);
  }
  await page.mouse.move(5, 450);
  // Longer than the 20 s a screen's snapshots are spaced by and the 5 s each is held.
  await page.waitForTimeout(40_000);
  for (const p of paths) expect(await saved(p), p).toContain('12 lamps');
});
