import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// A canvas of its own in front of a server that answers every path with the app, as a single-page app's dev server
// does (on 5197), over a project whose route files make the pages /, /orders and /pricing.
const PORT = 4593;
const APP = 5197;

let canvas: ChildProcess | undefined;
let app: http.Server | undefined;
let project: string;

test.beforeEach(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-promote-'));
  await fs.writeFile(path.join(project, 'package.json'), JSON.stringify({ dependencies: { astro: '*' } }));
  for (const route of ['index', 'orders', 'pricing']) {
    await fs.mkdir(path.join(project, 'src/pages'), { recursive: true });
    await fs.writeFile(path.join(project, 'src/pages', `${route}.astro`), '');
  }
  app = http.createServer((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><h1>The app</h1>');
  });
  await new Promise<void>((resolve) => app?.listen(APP, resolve));
  canvas = spawn(
    'node',
    [
      'bin/canvas.js',
      '--target',
      `http://localhost:${APP}`,
      '--port',
      String(PORT),
      '--app-port',
      String(PORT + 1),
      '--draft-port',
      String(PORT + 2),
      '--project',
      project,
    ],
    { stdio: 'ignore' },
  );
});
test.afterEach(async () => {
  canvas?.kill('SIGKILL');
  await new Promise((resolve) => (app ? app.close(resolve) : resolve(null)));
  await fs.rm(project, { recursive: true, force: true });
});

async function connect() {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${PORT}/__canvas/mcp`)));
  return client;
}

test("promoting a draft on an app that answers every path needs a page the project's routes name", async ({
  page,
  request,
}) => {
  await expect
    .poll(() =>
      request.get(`http://localhost:${PORT}/__canvas/api/app`).then(
        (r) => r.ok(),
        () => false,
      ),
    )
    .toBe(true);
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  const screen = (i: number) => page.locator('.device iframe').nth(i).contentFrame();
  await expect(screen(0).locator('h1')).toHaveText('The app');

  const claude = await connect();
  const html = '<!doctype html><title>Order</title><h1 class="mine">A draft</h1>';
  await claude.callTool({ name: 'draft_screen', arguments: { name: 'Order', html } });
  await expect(screen(1).locator('.mine')).toHaveText('A draft');
  const draft = '/__canvas-draft/order';
  const text = (r: unknown) => ((r as { content: { text: string }[] }).content[0] ?? { text: '' }).text;

  // Close to /orders but not a page of the project: refused, and the draft stays where it was.
  const refused = await claude.callTool({ name: 'promote_draft', arguments: { draft, page: '/order' } });
  expect(refused.isError).toBe(true);
  expect(text(refused)).toContain('Close: /orders');
  expect(text(refused)).toContain('force: true');
  expect(text(refused)).not.toContain('sitemap');
  await expect(screen(1).locator('.mine')).toHaveText('A draft');
  await expect(page.locator('.device-draft')).toHaveCount(1);
  await expect(fs.access(path.join(project, '.canvas/drafts/order.html'))).resolves.toBeUndefined();

  // A page the project names swaps, the draft going.
  const swapped = await claude.callTool({ name: 'promote_draft', arguments: { draft, page: '/orders' } });
  expect(swapped.isError).toBeFalsy();
  expect(text(swapped)).not.toContain('screenshot_page');
  await expect(page.locator('.device-draft')).toHaveCount(0);
  await expect(screen(1).locator('h1')).toHaveText('The app');
  await claude.close();
});

test('force swaps a page the routes do not show', async ({ page, request }) => {
  await expect
    .poll(() =>
      request.get(`http://localhost:${PORT}/__canvas/api/app`).then(
        (r) => r.ok(),
        () => false,
      ),
    )
    .toBe(true);
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  const claude = await connect();
  await claude.callTool({
    name: 'draft_screen',
    arguments: { name: 'Odd', html: '<!doctype html><h1 class="mine">A draft</h1>' },
  });
  await expect(page.locator('.device-draft')).toHaveCount(1);
  const forced = await claude.callTool({
    name: 'promote_draft',
    arguments: { draft: '/__canvas-draft/odd', page: '/made-in-code', force: true },
  });
  expect(forced.isError).toBeFalsy();
  await expect(page.locator('.device-draft')).toHaveCount(0);
  await claude.close();
});
