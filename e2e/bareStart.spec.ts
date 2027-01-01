import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from './test.ts';

// `canvas` with no address, from a copy of fixtures/bare-start, whose dev script names its port. A canvas of its own
// for each flow; the port is always named, since 4400 may be someone's.
const APP = 4789;
const PORT = 4780;
const NESTED = 4790;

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
  // The whole group: a script's server is its grandchild.
  if (app?.pid) {
    try {
      process.kill(-app.pid, 'SIGKILL');
    } catch {
      // Already gone.
    }
  }
  // Ended by SIGTERM, so that it stops the app it started.
  const ended = canvas && new Promise((done) => canvas?.once('close', done));
  canvas?.kill('SIGTERM');
  await ended;
  app = canvas = undefined;
  await fs.rm(folder, { recursive: true, force: true });
});

/** A server of the fixture's, in a group of its own, once it listens. */
async function serve(command: string, args: string[], cwd: string) {
  app = spawn(command, args, { cwd, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  app.stdout?.on('data', (d) => {
    out += String(d);
  });
  await expect.poll(() => out).toContain('Listening on');
}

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
  await serve('node', ['dev.mjs', '--port', String(APP)], folder);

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

test('an app running from a folder inside is told of, and not taken for this one’s', async () => {
  const inside = path.join(folder, 'wt', 'x');
  await fs.mkdir(inside, { recursive: true });
  await serve('node', [path.join(folder, 'dev.mjs'), '--port', String(NESTED)], inside);

  startCanvas();
  await expect.poll(() => said).toContain(`canvas --target http://localhost:${NESTED} --project wt/x`);
  expect(said).toContain("Your app isn't running. Start it from the board.");
  expect(said).toContain('An app is running from wt/x, inside this folder');
  await expect.poll(() => said).toContain(`App     http://localhost:${APP}`);
});

test('a server the folder’s own script started in a package is this folder’s', async () => {
  await fs.mkdir(path.join(folder, 'web'));
  const scripts = { dev: `cd web && node ../dev.mjs --port ${APP}` };
  await fs.writeFile(path.join(folder, 'package.json'), JSON.stringify({ private: true, scripts }));
  await serve('npm', ['run', 'dev'], folder);

  startCanvas();
  await expect.poll(() => said).toContain(`Found your app at http://localhost:${APP}`);
});
