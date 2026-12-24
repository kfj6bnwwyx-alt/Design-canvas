import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { inspectorStarted, screenSettled } from './helpers.ts';

// An edit applied while the screens show a deployed site (SPEC.md, section 6), which can't show a change until it's
// deployed: the edit stays Applied and says what it waits for, and is checked when the page loads again. The same under
// `--review` and without it, each with a canvas of its own in front of a site this file serves and "deploys" by changing
// what it answers. Claude's pictures of such a site are a visitor's: none of the cookies the canvas keeps go with them.

const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5292 + W;
const REVIEWED = 4604 + 4 * W;
const ELSEWHERE = 4624 + 4 * W;

/** The deployed site's padding, in px. */
let deployed = 12;
let site: http.Server;
/** The cookie each request for the page came with. */
let cookies: (string | undefined)[] = [];

// The header sits well down the page, clear of the notices over the top of the board.
const html = () => `<!doctype html><html><head><title>Deployed</title>
<style>body{margin:300px 40px;height:900px}.card-header{padding-top:${deployed}px}</style></head>
<body><div class="card-header">Recent orders</div></body></html>`;

test.setTimeout(60_000);

test.beforeAll(async () => {
  site = http.createServer((req, res) => {
    if (req.url === '/') cookies.push(req.headers.cookie);
    const headers = { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'session=signed-in; Path=/' };
    res.writeHead(200, headers).end(html());
  });
  await new Promise<void>((resolve) => site.listen(SITE, '127.0.0.1', resolve));
});

test.afterAll(() => {
  site?.closeAllConnections();
  site?.close();
});

/** A canvas in front of `target` for the tests around this. */
function useCanvas(port: number, target: string[]) {
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${port}` });

  test.beforeAll(async () => {
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-review-'));
    await fs.writeFile(path.join(project, 'package.json'), '{}');
    const args = ['bin/canvas.js', '--target', ...target, '--port', String(port), '--app-port', String(port + 1)];
    canvas = spawn('node', [...args, '--draft-port', String(port + 2), '--project', project], { stdio: 'ignore' });
    const up = () =>
      fetch(`http://localhost:${port}/__canvas/`).then(
        (r) => r.ok,
        () => false,
      );
    await expect.poll(up, { timeout: 20_000 }).toBe(true);
  });

  test.afterAll(async () => {
    canvas?.kill();
    await fs.rm(project, { recursive: true, force: true });
  });

  test.beforeEach(async ({ request }) => {
    deployed = 12;
    await request.delete('/__canvas/api/board/saved');
    const held = await request.get('/__canvas/api/edits').then((r) => r.json());
    for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
  });
}

const header = (page: Page) => page.locator('.device iframe').first().contentFrame().locator('.card-header');
const state = (page: Page) => page.locator('.edit-state');

async function waitsForDeploy(page: Page) {
  await page.goto('/__canvas/');
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await header(page).click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('14');
  await top.press('Enter');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(state(page)).toHaveText('Waiting for Claude');
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/status', { data: { id: held.id, status: 'applied' } });

  await expect(state(page)).toHaveText('Applied, waiting for a deploy');
  await expect(page.locator('.edit-unchecked')).toContainText('deployed site');
  // The look at the site is over (the preview is back), and it still waits.
  await expect(header(page)).toHaveAttribute('style', /padding-top/);
  await expect(state(page)).toHaveText('Applied, waiting for a deploy');
  const status = () =>
    page.request
      .get('/__canvas/api/edits')
      .then((r) => r.json())
      .then(([e]) => e.status);
  expect(await status()).toBe('applied');

  // Opened again with nothing deployed: looked at again, and still waiting.
  await page.reload();
  await expect(header(page)).toHaveAttribute('style', /padding-top/);
  await expect(state(page)).toHaveText('Applied, waiting for a deploy');

  deployed = 14;
  await page.reload();
  await expect(state(page)).toHaveText('Verified');
  await expect(header(page)).toHaveCSS('padding-top', '14px');
}

/** A picture Claude asks for, over the canvas's own MCP server. */
async function screenshot(baseURL: string | undefined) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${baseURL}/__canvas/mcp`)));
  const answer = await client.callTool({ name: 'screenshot_page', arguments: { page: '/' } });
  await client.close();
  return answer;
}

/** The screen is signed in through the cookies the canvas keeps; Claude's picture of the same page isn't. */
async function pictureIsVisitors(page: Page, baseURL: string | undefined) {
  await page.goto('/__canvas/');
  await inspectorStarted(page, 0);
  // Its first load was given the cookie; this one sends it.
  await page.reload();
  await inspectorStarted(page, 0);
  expect(cookies.at(-1)).toBe('session=signed-in');
  cookies = [];
  expect((await screenshot(baseURL)).isError).toBeFalsy();
  expect(cookies).toEqual([undefined]);
  await page.reload();
  await inspectorStarted(page, 0);
  expect(cookies.at(-1)).toBe('session=signed-in');
}

for (const [how, port, target] of [
  ['under review', REVIEWED, [`http://localhost:${SITE}`, '--review']],
  // An address of this machine that the canvas doesn't know for one, so it stands for any site elsewhere.
  ['of a site elsewhere, not under review', ELSEWHERE, [`http://0.0.0.0:${SITE}`]],
] as const) {
  test.describe(how, () => {
    useCanvas(port, [...target]);

    test('an applied edit waits for a deploy instead of failing, and is verified once the site shows it', async ({
      page,
    }) => {
      await waitsForDeploy(page);
    });

    test('Claude’s picture of a page is a visitor’s, with none of the cookies the canvas keeps', async ({
      page,
      baseURL,
    }) => {
      await pictureIsVisitors(page, baseURL);
    });
  });
}
