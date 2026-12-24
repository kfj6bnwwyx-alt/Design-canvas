import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { inspectorStarted } from './helpers.ts';

// Two of Claude's runs going at once (SPEC.md, "Claude from the board"), which only `CANVAS_RUNS_AT_ONCE=2` allows. A
// canvas of its own with that set, in front of a small app this file serves. `claude` is fixtures/fake-claude.mjs.

const APP = 5266;
const CANVAS = 4616;

let app: http.Server;
let canvas: ChildProcess;
let project: string;

test.use({ baseURL: `http://localhost:${CANVAS}` });
test.setTimeout(60_000);

test.beforeAll(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-two-runs-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  app = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>App</title><body style="margin:120px 40px"><h1>${req.url}</h1></body>`);
  });
  await new Promise<void>((resolve) => app.listen(APP, '127.0.0.1', resolve));
  const args = ['bin/canvas.js', '--target', `http://localhost:${APP}`, '--port', String(CANVAS)];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, {
    stdio: 'ignore',
    env: { ...process.env, CANVAS_RUNS_AT_ONCE: '2', CANVAS_FAKE_TAKES: '1' },
  });
  const up = () =>
    fetch(`http://localhost:${CANVAS}/__canvas/`).then(
      (r) => r.ok,
      () => false,
    );
  await expect.poll(up, { timeout: 20_000 }).toBe(true);
});

test.afterAll(async () => {
  canvas?.kill();
  app?.closeAllConnections();
  app?.close();
  await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

const post = (request: APIRequestContext, route: string, data: unknown = {}) =>
  request.post(`/__canvas/api/claude/${route}`, { data });

test.beforeEach(async ({ request }) => {
  await post(request, 'clear');
  await request.delete('/__canvas/api/board/saved');
});
test.afterEach(({ request }) => post(request, 'clear'));

/** The board with a screen on each of two pages, and Claude's panel open. */
async function open(page: Page) {
  await page.goto('/__canvas/');
  await inspectorStarted(page, 0);
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`http://localhost:${CANVAS}/__canvas/mcp`)));
  for (const at of ['/a', '/b']) {
    const added = await client.callTool({ name: 'add_screen', arguments: { page: at, device: 'Mobile' } });
    expect(added.isError).toBeFalsy();
  }
  await client.callTool({ name: 'set_status', arguments: { text: '' } });
  await client.close();
  await page.getByRole('tab', { name: 'Claude' }).click();
}

/** Ask about the screen on `on`, as the ask box does. */
async function ask(page: Page, prompt: string, on: string) {
  const target = { page: on, device: 'Mobile', name: on };
  expect((await post(page.request, 'ask', { prompt, mode: 'change', target })).ok()).toBe(true);
}

const strip = (page: Page) => page.getByRole('region', { name: 'Runs going' });
const cards = (page: Page) => page.getByRole('alert').filter({ hasText: 'wants to' });
const card = (page: Page, about: string) => cards(page).filter({ hasText: new RegExp(`For: .*${about}`) });
const turn = (page: Page, prompt: string) => page.locator('.claude-turn', { hasText: prompt });
const lines = (page: Page) => page.locator('.agent-line-row');
const markers = (page: Page) => page.locator('.agent-marker .agent-avatar');

test('two requests about two pages both go, each with its own row, status, marker and Stop', async ({ page }) => {
  await open(page);
  await ask(page, 'hold beside, first', '/a');
  // One alone looks as it always has.
  await expect(page.locator('.agent-line')).toHaveText(/Claude · Looking at \/a/);
  await expect(strip(page)).toHaveCount(0);
  await expect(markers(page)).toHaveText(['C']);
  await expect(page.getByRole('button', { name: 'Stop', exact: true })).toBeVisible();

  await ask(page, 'hold beside, second', '/b');
  await expect(strip(page).getByRole('listitem')).toHaveText([/first.*Looking at \/a/, /second.*Looking at \/b/]);
  await expect(lines(page)).toHaveText([/first · Looking at \/a/, /second · Looking at \/b/]);
  // Clear of the notices under it.
  const second = await lines(page).nth(1).boundingBox();
  const notices = await page.locator('.notice-stack').boundingBox();
  if (!second || !notices) throw new Error('no row, or no notice');
  expect(second.y + second.height).toBeLessThan(notices.y);
  await expect(markers(page)).toHaveText(['1', '2']);
  await expect(page.locator('.device-working')).toHaveCount(2);
  await expect(turn(page, 'second')).toContainText('Started beside another run, without the earlier conversation');
  await expect(page.getByRole('button', { name: 'Stop all' })).toBeVisible();

  await strip(page).getByRole('button', { name: 'Stop: hold beside, first' }).click();
  await expect(turn(page, 'first')).toContainText('Stopped');
  await expect(strip(page)).toHaveCount(0);
  await expect(page.locator('.agent-line')).toHaveText(/Claude · Looking at \/b/);
  await expect(page.locator('.device-working')).toHaveCount(1);
  await expect(turn(page, 'second')).not.toContainText('Stopped');
});

test('a request about a page a run is on waits and says so, and goes once that one is stopped', async ({ page }) => {
  await open(page);
  await ask(page, 'hold beside, first', '/a');
  await ask(page, 'hold beside, second', '/b');
  await ask(page, 'say hello, third', '/a');
  await ask(page, 'say hello, fourth', '/');
  await expect(turn(page, 'third')).toContainText('Waiting: a run is on this page');
  await expect(turn(page, 'fourth')).toContainText('Waiting: two runs are going');

  await strip(page).getByRole('button', { name: 'Stop: hold beside, first' }).click();
  await expect(turn(page, 'third')).toContainText('You said: say hello, third');
  await expect(turn(page, 'fourth')).toContainText('You said: say hello, fourth');
  await expect(turn(page, 'second')).not.toContainText('Stopped');
});

test('each card says which request it is for, and a yes for the run in one still asks in the other', async ({
  page,
}) => {
  await open(page);
  await ask(page, 'change several files, first', '/a');
  await ask(page, 'change the source, second', '/b');
  await expect(card(page, 'change several files, first')).toContainText('src/one.css');
  await expect(card(page, 'change the source, second')).toContainText('src/app.css');
  await expect(cards(page)).toHaveCount(2);

  // Its next file in that folder needs no yes; the other run's file in the same folder does.
  await card(page, 'first').getByRole('button', { name: 'Allow for this run' }).click();
  await expect(card(page, 'first')).toContainText('package.json');
  await expect(card(page, 'second')).toContainText('src/app.css');
  await card(page, 'second').getByRole('button', { name: "Don't allow" }).click();
  await expect(turn(page, 'second')).toContainText('Not allowed, so I left it.');
  await expect(card(page, 'first')).toContainText('package.json');
});

test('a file one run was allowed to change is refused to the other, which nobody is asked about', async ({ page }) => {
  await open(page);
  await ask(page, 'change the shared file, first', '/a');
  await card(page, 'first').getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(turn(page, 'first')).toContainText('allow');
  await ask(page, 'change the shared file, second', '/b');
  await expect(turn(page, 'second')).toContainText('Another request from the canvas is changing this file right now');
  await expect(cards(page)).toHaveCount(0);

  // Free again once the first is over.
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(turn(page, 'first')).toContainText('Stopped');
  await ask(page, 'change the shared file, third', '/b');
  await expect(card(page, 'third')).toContainText('src/shared.css');
});

test('two at once can’t be told to run every command, and a card says why each asks', async ({ page }) => {
  await open(page);
  await ask(page, 'run commands, first', '/a');
  await ask(page, 'hold beside, second', '/b');
  await expect(strip(page)).toBeVisible();
  await expect(card(page, 'first')).toContainText('Another request is running too, so every command asks.');
  await expect(card(page, 'first').getByRole('button', { name: 'Allow for this run' })).toHaveCount(0);
});

test('sent edits are applied beside a request on another page, and the next send waits for that', async ({ page }) => {
  await open(page);
  await ask(page, 'hold beside, first', '/a');
  const send = async (id: string, on: string, text: string) => {
    const edit = {
      id,
      framework: 'unknown',
      css: 'none',
      element: { source: null, page: on, selector: 'h1', classes: '', text, html: '<h1></h1>' },
      changes: [{ prop: 'padding-top', from: '0px', to: '8px' }],
      status: 'pending',
    };
    const headers = { origin: `http://localhost:${CANVAS}` };
    expect((await page.request.post('/__canvas/api/edits', { data: { edits: [edit] }, headers })).ok()).toBe(true);
  };
  await send('two-runs-1', '/b', 'hold the run');
  const sends = turn(page, 'I sent edits from the canvas');
  await expect(sends).toContainText('got two-runs-1');
  await expect(strip(page).getByRole('listitem')).toHaveText([/hold beside, first/, /1 edit on \/b/]);
  await send('two-runs-2', '/c', '');
  await expect(sends.last()).toContainText('Waiting: a run is applying edits');
  await page.request.post('/__canvas/api/edits/withdraw', { data: { ids: ['two-runs-1', 'two-runs-2'] } });
});
