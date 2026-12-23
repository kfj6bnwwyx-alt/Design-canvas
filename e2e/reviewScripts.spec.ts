import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { inspectorStarted, screen } from './helpers.ts';

// A site under review whose scripts set `location` to its own full address: the screen stays in the canvas.

const SITE_PORT = 5198;
const SITE = `http://localhost:${SITE_PORT}`;
// The same server under another name is another site, which the canvas leaves to go where it says.
const ELSEWHERE = `http://127.0.0.1:${SITE_PORT}`;
// The same site under its other addresses: with `www.`, and with `https`.
const WWW = `http://www.localhost:${SITE_PORT}`;
const SECURE = `https://localhost:${SITE_PORT}`;
const PORT = 4596;
const APP = `http://localhost:${PORT + 1}`;

const button = (id: string, script: string) => `<button id="${id}" onclick="${script}">${id}</button>`;
const PAGES: Record<string, string> = {
  '/': [
    '<h1>Home</h1>',
    button('assign', `location.href='${SITE}/about?from=assign#top'`),
    button('replace', `location.replace('${SITE}/about?from=replace')`),
    button('other', `location.assign('${ELSEWHERE}/about?from=other')`),
    button('www', `location.assign('${WWW}/about?from=www')`),
    button('secure', `location.href='${SECURE}/about?from=secure'`),
    button('window', `window.open('${SITE}/about?from=window')`),
    button('relative', `window.open('/about?from=relative', 'help')`),
    `<a id="blank" target="_blank" href="${SITE}/about?from=blank">blank</a>`,
    `<a id="mine" target="_blank" href="/about?from=mine" onclick="event.preventDefault()">mine</a>`,
    `<form method="post" action="${SITE}/send"><button id="post">post</button></form>`,
    `<form method="post" action="${WWW}/refused"><button id="refused">refused</button></form>`,
    `<form id="scripted" method="post" action="${SITE}/send"></form>`,
    button('scripted-button', "document.getElementById('scripted').submit()"),
    `<form method="post" action="/elsewhere"><button id="formaction" formaction="${SITE}/send" formtarget="_blank">a</button></form>`,
  ].join(''),
  '/about': '<h1>About</h1>',
  // A page no screen shows, styled by the site's full address.
  '/pricing': `<link rel="stylesheet" href="${SITE}/style.css"><h1>Pricing</h1><p class="plan">Basic</p>`,
  // Sent on by a script of its own as it loads, before the page has finished.
  '/send': '<h1>Sent</h1>',
  // A script that moves every visitor to the www address, this canvas's included.
  '/canon': `<script>if (location.hostname !== 'www.localhost') location.replace('${WWW}' + location.pathname)</script><h1>Canon</h1>`,
  '/early': `<script>location.href='${SITE}/about?from=early'</script><h1>Early</h1>`,
};

let site: http.Server;
/** The writes the site itself was sent, by the host they were sent to. */
let posts: string[] = [];
/** What the site was asked for, with the cookie and the bypass header that came with it. */
let asked: { url: string; cookie?: string; bypass?: string }[] = [];
let canvas: ChildProcess;
let project: string;

test.beforeAll(async () => {
  site = http.createServer((req, res) => {
    asked.push({
      url: req.url ?? '',
      cookie: req.headers.cookie,
      bypass: req.headers['x-vercel-protection-bypass'] as string | undefined,
    });
    if (req.url === '/style.css') {
      res.writeHead(200, { 'content-type': 'text/css' }).end('h1 { color: rgb(1, 2, 3); }');
      return;
    }
    if (req.method === 'POST') posts.push(`${req.headers.origin} ${req.url}`);
    const body = PAGES[(req.url ?? '/').split('?')[0]] ?? '<h1>None</h1>';
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'session=secret; path=/' })
      .end(`<!doctype html><html><head></head><body>${body}</body></html>`);
  });
  await new Promise<void>((resolve) => site.listen(SITE_PORT, resolve));
});
test.afterAll(() => {
  site.close();
});

// A canvas and a board for each test: a screen a script moves is saved where it went, which the next test mustn't get.
test.beforeEach(async ({ request }) => {
  posts = [];
  asked = [];
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-review-'));
  canvas = spawn(
    'node',
    [
      'bin/canvas.js',
      '--review',
      '--allow',
      '/send',
      '--target',
      SITE,
      '--port',
      String(PORT),
      '--app-port',
      String(PORT + 1),
      '--draft-port',
      String(PORT + 2),
      '--project',
      project,
    ],
    { stdio: 'ignore', env: { ...process.env, CANVAS_BYPASS_TOKEN: 'let-me-in' } },
  );
  await expect
    .poll(() =>
      request.get(`http://localhost:${PORT}/__canvas/api/config`).then(
        (r) => r.ok(),
        () => false,
      ),
    )
    .toBe(true);
});
test.afterEach(async () => {
  const gone = new Promise((resolve) => canvas.once('exit', resolve));
  canvas.kill('SIGKILL');
  await gone;
  await fs.rm(project, { recursive: true, force: true });
});

const address = (page: Page) =>
  screen(page, 0)
    .locator(':root')
    .evaluate(() => location.href);

// Clicked once the call has returned: a click that takes the frame to another document can lose Playwright's answer,
// and it then looks for the button again in the page it went to.
const press = (page: Page, id: string) =>
  screen(page, 0)
    .locator(`#${id}`)
    .evaluate((el: HTMLElement) => void setTimeout(() => el.click()));

async function home(page: Page) {
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  await expect(screen(page, 0).locator('h1')).toHaveText('Home');
  await inspectorStarted(page, 0);
}

/** As `home`, with the screen in Interact, where a form the page sends is sent. */
async function using(page: Page) {
  await home(page);
  await page.keyboard.press('i');
  await expect(page.getByRole('radio', { name: /^Interact/ })).toBeChecked();
}

for (const [how, landed] of [
  ['assign', `${APP}/about?from=assign#top`],
  ['replace', `${APP}/about?from=replace`],
]) {
  test(`a script that goes to the site's full address with ${how} stays in the canvas`, async ({ page }) => {
    await home(page);
    await press(page, how);
    await expect(screen(page, 0).locator('h1')).toHaveText('About');
    expect(await address(page)).toBe(landed);
    await inspectorStarted(page, 0);
  });
}

test('a script that goes to another site is left alone', async ({ page }) => {
  await home(page);
  await press(page, 'other');
  await expect(screen(page, 0).locator('h1')).toHaveText('About');
  expect(await address(page)).toBe(`${ELSEWHERE}/about?from=other`);
});

test('a script that goes there while the page is still loading stays too', async ({ page }) => {
  await home(page);
  await screen(page, 0)
    .locator(':root')
    .evaluate(() => location.assign('/early'));
  await expect(screen(page, 0).locator('h1')).toHaveText('About');
  expect(await address(page)).toBe(`${APP}/about?from=early`);
});

for (const [id, from, what] of [
  ['www', 'www', "a move to the site's www address"],
  ['secure', 'secure', "a move to the site's https address"],
  ['window', 'window', 'a window a script opens on the site'],
  ['relative', 'relative', 'a named window a script opens on a path'],
  ['blank', 'blank', 'a link that opens a new window'],
]) {
  test(`${what} stays in the screen`, async ({ page }) => {
    await using(page);
    const opened: string[] = [];
    page.context().on('page', (p) => opened.push(p.url()));
    await press(page, id);
    await expect(screen(page, 0).locator('h1')).toHaveText('About');
    expect(await address(page)).toBe(`${APP}/about?from=${from}`);
    await inspectorStarted(page, 0);
    expect(opened).toEqual([]);
  });
}

test("a new-window link the page's own script handles is left to it", async ({ page }) => {
  await using(page);
  const before = await address(page);
  await press(page, 'mine');
  await screen(page, 0)
    .locator('#window')
    .evaluate(() => new Promise((r) => setTimeout(r)));
  expect(await address(page)).toBe(before);
});

for (const [id, what] of [
  ['post', "to the site's full address"],
  ['scripted-button', 'a script submits'],
  ['formaction', 'with a button that sends it to a new window'],
]) {
  test(`a form ${what} posts through the canvas`, async ({ page }) => {
    await using(page);
    await press(page, id);
    await expect(screen(page, 0).locator('h1')).toHaveText('Sent');
    expect(await address(page)).toBe(`${APP}/send`);
    // Sent once, by the canvas on the reviewer's behalf.
    expect(posts).toEqual([`${SITE} /send`]);
  });
}

test('a form to another address of the site is refused by safe mode like any write', async ({ page }) => {
  await using(page);
  await press(page, 'refused');
  await expect.poll(() => address(page)).toBe(`${APP}/refused`);
  await expect(page.getByText('POST /refused')).toBeVisible();
  expect(posts).toEqual([]);
});

test('a script that moves every visitor to the www address is stopped there, not followed round and round', async ({
  page,
}) => {
  let loads = 0;
  page.on('request', (r) => {
    if (r.url().startsWith(`${APP}/canon`)) loads += 1;
  });
  await using(page);
  await screen(page, 0)
    .locator(':root')
    .evaluate(() => location.assign('/canon'));
  await expect(screen(page, 0).locator('h1')).toHaveText('Canon');
  await inspectorStarted(page, 0);
  expect(await address(page)).toBe(`${APP}/canon`);
  expect(loads).toBe(1);
});

test('an element of a page of the site can be drawn over, from the page as a visitor gets it', async ({ page }) => {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  await home(page);
  const claude = new Client({ name: 'e2e', version: '1.0.0' });
  await claude.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/__canvas/mcp`)));
  asked = [];
  const reply = await claude.callTool({
    name: 'draft_screen',
    arguments: { name: 'Pro', from_page: '/pricing', selector: 'p.plan', element_html: '<p class="plan">Pro</p>' },
  });
  expect(reply.isError).toBeFalsy();
  await expect(screen(page, 1).locator('.plan')).toHaveText('Pro');
  await expect(screen(page, 1).locator('h1')).toHaveCSS('color', 'rgb(1, 2, 3)');
  // Asked for once as a visitor: with the preview's bypass and none of the cookies the site gave the canvas.
  expect(asked.filter((a) => a.url === '/pricing')).toEqual([{ url: '/pricing', bypass: 'let-me-in' }]);
  await claude.close();
});
