import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { inspectorStarted, screenSettled } from './helpers.ts';

// An edit applied under `--review` (SPEC.md, section 6): the screens show the deployed site, which can't show a change
// until it's deployed, so the edit stays Applied and says what it waits for, and is checked when the page loads again.
// A canvas of its own, reviewing a site this file serves and "deploys" by changing what it answers.

const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5292 + W;
const CANVAS = 4604 + 4 * W;

/** The deployed site's padding, in px. */
let deployed = 12;
let site: http.Server;
let canvas: ChildProcess;
let project: string;

// The header sits well down the page, clear of the notices over the top of the board.
const html = () => `<!doctype html><html><head><title>Deployed</title>
<style>body{margin:300px 40px;height:900px}.card-header{padding-top:${deployed}px}</style></head>
<body><div class="card-header">Recent orders</div></body></html>`;

test.use({ baseURL: `http://localhost:${CANVAS}` });
test.setTimeout(60_000);

test.beforeAll(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-review-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  site = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(html());
  });
  await new Promise<void>((resolve) => site.listen(SITE, '127.0.0.1', resolve));
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE}`, '--review', '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await expect
    .poll(
      () =>
        fetch(`http://localhost:${CANVAS}/__canvas/`).then(
          (r) => r.ok,
          () => false,
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
});

test.afterAll(async () => {
  canvas?.kill();
  site?.closeAllConnections();
  site?.close();
  await fs.rm(project, { recursive: true, force: true });
});

test.beforeEach(async ({ request }) => {
  deployed = 12;
  await request.delete('/__canvas/api/board/saved');
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
});

const header = (page: Page) => page.locator('.device iframe').first().contentFrame().locator('.card-header');
const state = (page: Page) => page.locator('.edit-state');

test('an applied edit waits for a deploy instead of failing, and is verified once the site shows it', async ({
  page,
}) => {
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
});
