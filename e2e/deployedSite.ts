import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { inspectorStarted, screenSettled } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// A site this process serves and "deploys" by changing what it answers, and a canvas of its own in front of it. For the
// flows of a deployed site (e2e/reviewEdits.spec.ts, e2e/sourceHere.spec.ts).

/** A page no screen opens by itself, whose stylesheet names a font and a picture nothing else does. */
const PRICING = `<!doctype html><html><head><title>Pricing</title><link rel="stylesheet" href="/pricing.css"></head>
<body><h1 class="priced">Pricing</h1><p class="plan">Basic</p></body></html>`;

/** A page that marks nothing itself: what is private on it is the project's to name (`.canvas/private.json`). */
const PEOPLE = `<!doctype html><html><head><title>People</title><style>body{margin:300px 40px}</style></head><body>
<h1 class="is-secret">zqc2 <b>zqc1</b></h1><p id="plain">Everyone</p>
<p data-pii="zqc5pjattr" title="zqc3">zqc4 owes money</p></body></html>`;

/** A page under a folder, which names everything it looks like beside itself. */
const POST = `<!doctype html><html><head><title>A post</title><link rel="stylesheet" href="css/post.css">
<style>.tile{width:40px;height:40px;background-image:url(img/b.svg)}</style></head>
<body><h1>A post</h1><img class="plain" src="img/a.svg" alt=""><img class="set" srcset="./img/b.svg 1x" alt="">
<div class="tile"></div><p class="plan">Basic</p></body></html>`;

const square = (size: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}"/></svg>`;

/** What the site's pages load for their look. */
const LOOKS: Record<string, [string, string | Buffer]> = {
  '/app.css': ['text/css', '.from-app{color:rgb(12,34,56)}'],
  '/shown.svg': [
    'image/svg+xml',
    '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20"/></svg>',
  ],
  '/blog/post.html': ['text/html; charset=utf-8', POST],
  '/blog/css/post.css': [
    'text/css',
    '@font-face{font-family:Posted;src:url(../fonts/face.ttf)}h1{font-family:Posted;color:rgb(12,34,56)}',
  ],
  '/blog/fonts/face.ttf': ['font/ttf', readFileSync('fixtures/tailwind-html/fixture-font.ttf')],
  '/blog/img/a.svg': ['image/svg+xml', square(12)],
  '/blog/img/b.svg': ['image/svg+xml', square(14)],
  '/people': ['text/html; charset=utf-8', PEOPLE],
  '/pricing': ['text/html; charset=utf-8', PRICING],
  '/pricing.css': [
    'text/css',
    "@font-face{font-family:Priced;src:url(face.ttf?v=1)}.priced{font-family:Priced;background-image:url('/tile.svg?v=1')}",
  ],
  '/face.ttf': ['font/ttf', readFileSync('fixtures/tailwind-html/fixture-font.ttf')],
  '/tile.svg': ['image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>'],
};

export class DeployedSite {
  /** The deployed site's padding, in px. */
  padding = 12;
  /** The cookie each request for the page came with. */
  cookies: (string | undefined)[] = [];
  /** Every address asked for, and the address of what asked. */
  asked: string[] = [];
  referers: string[] = [];
  private server: http.Server | undefined;

  constructor(readonly port: number) {}

  // The header sits well down the page, clear of the notices over the top of the board.
  private html() {
    return `<!doctype html><html><head><title>Deployed</title>
<link rel="stylesheet" href="/app.css">
<style>body{margin:300px 40px;height:900px}.card-header{padding-top:${this.padding}px}</style></head>
<body><div class="card-header">Recent orders</div><img src="/shown.svg" alt="" width="20" height="20"></body></html>`;
  }

  async listen() {
    this.server = http.createServer((req, res) => {
      this.asked.push(req.url ?? '');
      this.referers.push(req.headers.referer ?? '');
      if (req.url === '/') this.cookies.push(req.headers.cookie);
      const look = LOOKS[(req.url ?? '').split('?')[0]];
      if (look) return void res.writeHead(200, { 'content-type': look[0], 'cache-control': 'no-store' }).end(look[1]);
      const headers = { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'session=signed-in; Path=/' };
      res.writeHead(200, headers).end(this.html());
    });
    await new Promise<void>((resolve) => this.server?.listen(this.port, '127.0.0.1', resolve));
  }

  close() {
    this.server?.closeAllConnections();
    this.server?.close();
  }
}

/** A canvas in front of `target` (and whatever else goes on its line) for the tests around this. */
export function useCanvas(
  site: DeployedSite,
  port: number,
  target: string[],
  plant?: (project: string) => Promise<void>,
) {
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${port}` });

  test.beforeAll(async () => {
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-deployed-'));
    await fs.writeFile(path.join(project, 'package.json'), '{}');
    await plant?.(project);
    const args = ['bin/canvas.js', '--target', ...target, '--port', String(port), '--app-port', String(port + 1)];
    canvas = spawn('node', [...args, '--draft-port', String(port + 2), '--project', project], {
      stdio: 'ignore',
      env: { ...process.env, CANVAS_FAKE_TAKES: '1' },
    });
    const up = () =>
      fetch(`http://localhost:${port}/__canvas/`).then(
        (r) => r.ok,
        () => false,
      );
    await expect.poll(up, { timeout: 20_000 }).toBe(true);
  });

  test.afterAll(async () => {
    canvas?.kill();
    await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test.beforeEach(async ({ request }) => {
    site.padding = 12;
    await request.delete('/__canvas/api/board/saved');
    const held = await request.get('/__canvas/api/edits').then((r) => r.json());
    for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
  });
}

const header = (page: Page) => page.locator('.device iframe').first().contentFrame().locator('.card-header');
export const editState = (page: Page) => page.locator('.edit-state');

/** Change the header's padding in the panel and send it. */
export async function sendPadding(page: Page) {
  await page.goto('/__canvas/');
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await header(page).click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('14');
  await top.press('Enter');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
}

const heldEdit = (page: Page) =>
  page.request
    .get('/__canvas/api/edits')
    .then((r) => r.json())
    .then(([e]) => e);

/** The sent edit is applied in the source: it waits for the deploy, and is verified once the site shows it. */
export async function waitsForDeploy(page: Page, site: DeployedSite, whenWaiting?: () => Promise<void>) {
  await page.request.post('/__canvas/api/edits/status', { data: { id: (await heldEdit(page)).id, status: 'applied' } });

  await expect(editState(page)).toHaveText('Applied, waiting for a deploy');
  await expect(page.locator('.edit-unchecked')).toContainText('deployed site');
  // The look at the site is over (the preview is back), and it still waits.
  await expect(header(page)).toHaveAttribute('style', /padding-top/);
  await expect(editState(page)).toHaveText('Applied, waiting for a deploy');
  expect((await heldEdit(page)).status).toBe('applied');
  await whenWaiting?.();

  // Opened again with nothing deployed: looked at again, and still waiting.
  await page.reload();
  await expect(header(page)).toHaveAttribute('style', /padding-top/);
  await expect(editState(page)).toHaveText('Applied, waiting for a deploy');

  site.padding = 14;
  await page.reload();
  await expect(editState(page)).toHaveText('Verified');
  await expect(header(page)).toHaveCSS('padding-top', '14px');
}

/** What Claude is answered by one of its tools, over the canvas's own MCP server. */
export async function askTool(baseURL: string | undefined, name: string, args: Record<string, unknown> = {}) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${baseURL}/__canvas/mcp`)));
  const answer = await client.callTool({ name, arguments: args });
  await client.close();
  return answer;
}

/** The screen is signed in through the cookies the canvas keeps; Claude's picture of the same page isn't. */
export async function pictureIsVisitors(page: Page, site: DeployedSite, baseURL: string | undefined) {
  await page.goto('/__canvas/');
  await inspectorStarted(page, 0);
  // Its first load was given the cookie; this one sends it.
  await page.reload();
  await inspectorStarted(page, 0);
  expect(site.cookies.at(-1)).toBe('session=signed-in');
  site.cookies = [];
  expect((await askTool(baseURL, 'screenshot_page', { page: '/' })).isError).toBeFalsy();
  expect(site.cookies).toEqual([undefined]);
  await page.reload();
  await inspectorStarted(page, 0);
  expect(site.cookies.at(-1)).toBe('session=signed-in');
}
