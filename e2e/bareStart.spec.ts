import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from './test.ts';

// `canvas` with no address, from a copy of fixtures/bare-start, whose dev script names its port. A canvas of its own
// for each flow; the port is always named, since 4400 may be someone's.
const APP = 4739;
const PORT = 4730;

let folder: string;
let app: ChildProcess | undefined;
let canvas: ChildProcess | undefined;
let said = '';

test.describe.configure({ mode: 'serial' });

test.beforeEach(async () => {
  folder = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-bare-')));
  await fs.cp('fixtures/bare-start', folder, { recursive: true });
  said = '';
});
test.afterEach(async () => {
  app?.kill('SIGKILL');
  // Ended by SIGTERM, so that it stops the app it started.
  const ended = canvas && new Promise((done) => canvas?.once('close', done));
  canvas?.kill('SIGTERM');
  await ended;
  app = canvas = undefined;
  await fs.rm(folder, { recursive: true, force: true });
});

/** `canvas`, from the app's folder, with no address. */
function startCanvas() {
  const ports = ['--port', PORT, '--app-port', PORT + 1, '--draft-port', PORT + 2].map(String);
  canvas = spawn('node', [path.resolve('bin/canvas.js'), '--no-claude', ...ports], {
    cwd: folder,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  canvas.stdout?.on('data', (d) => {
    said += String(d);
  });
}

const heading = (page: import('@playwright/test').Page) =>
  page.locator('.device iframe').first().contentFrame().getByRole('heading', { name: 'The found app' });

test('the app running from the folder is found and shown', async ({ page }) => {
  app = spawn('node', ['dev.mjs', '--port', String(APP)], { cwd: folder, stdio: ['ignore', 'pipe', 'ignore'] });
  await new Promise((up) => app?.stdout?.once('data', up));

  startCanvas();
  await expect.poll(() => said).toContain(`Canvas  http://localhost:${PORT}/__canvas/`);
  expect(said).toContain(`Found your app at http://localhost:${APP}`);
  expect(said).toContain(`App     http://localhost:${APP}`);
  expect(said).not.toContain('MCP');

  await page.goto(`http://localhost:${PORT}/__canvas/`);
  await expect(heading(page)).toBeVisible();
});

test('an app that isn’t running is started from the board', async ({ page }) => {
  startCanvas();
  await expect.poll(() => said).toContain("Your app isn't running. Start it from the board.");
  await expect.poll(() => said).toContain(`App     http://localhost:${APP}`);

  await page.goto(`http://localhost:${PORT}/__canvas/`);
  await page.getByRole('button', { name: /^Run npm run dev/ }).click();
  await expect(heading(page)).toBeVisible();
});
