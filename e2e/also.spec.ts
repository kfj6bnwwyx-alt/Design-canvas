import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';

// Canvases of their own, in front of a copy of fixtures/also-api: the app on 5195, its API on 5196.
const PORT = 4590;
const API = `http://localhost:${PORT}/__canvas/api`;
const TARGET = 'http://localhost:5195';

const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

let canvas: ChildProcess | undefined;
let project: string;
let stderr = '';

test.beforeEach(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-also-'));
  await fs.cp('fixtures/also-api', project, { recursive: true });
  stderr = '';
});
test.afterEach(async () => {
  canvas?.kill('SIGKILL');
  for (const name of ['dev', 'api']) {
    const pid = Number(await fs.readFile(path.join(project, '.pids', name), 'utf8').catch(() => 0));
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
  }
  await fs.rm(project, { recursive: true, force: true });
});

function startCanvas(...extra: string[]) {
  canvas = spawn(
    'node',
    [
      'bin/canvas.js',
      '--target',
      TARGET,
      '--port',
      String(PORT),
      '--app-port',
      String(PORT + 1),
      '--draft-port',
      String(PORT + 2),
      '--project',
      project,
      ...extra,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  canvas.stderr?.on('data', (d) => {
    stderr += String(d);
  });
}

const ready = (request: import('@playwright/test').APIRequestContext) =>
  expect
    .poll(() =>
      request.get(`${API}/app`).then(
        (r) => r.ok(),
        () => false,
      ),
    )
    .toBe(true);

test('a second script is started with the app, named in the notice, and stops when the canvas does', async ({
  page,
  request,
}) => {
  startCanvas('--also', 'api');
  await ready(request);
  await page.goto(`http://localhost:${PORT}/__canvas/`);

  // The project is in the temporary folder, which has a notice of its own: this is the one about the app.
  const notice = page.locator('.app-down').filter({ hasText: 'npm run dev' });
  await expect(notice).toContainText("isn't running");
  await expect(notice).toContainText('npm run api');
  await expect(notice).toContainText('node api.mjs');
  await expect(notice).toContainText('will start first');

  await notice.getByRole('button', { name: /^Run npm run dev/ }).click();
  const screen = page.locator('.device iframe').first().contentFrame();
  // The app asked the API when it served the page: the API was already there.
  await expect(screen.locator('#api')).toHaveText('from the API', { timeout: 15_000 });
  // Where the API says it is isn't taken for the app's: the app is shown from where it was, so the board never moved.
  expect((await (await request.get(`${API}/app`)).json()).shownFrom).toBeNull();
  const status = await (await request.get(`${API}/app`)).json();
  expect(status.also).toMatchObject([{ script: 'api', command: 'npm run api', state: 'running' }]);

  const pids = await Promise.all(
    ['dev', 'api'].map(async (n) => Number(await fs.readFile(path.join(project, '.pids', n), 'utf8'))),
  );
  expect(pids.every(alive)).toBe(true);
  canvas?.kill('SIGTERM');
  await expect.poll(() => pids.some(alive), { timeout: 10_000 }).toBe(false);
});

test('an API slow to come up is waited for, so the app asks it nothing it can fail', async ({ page, request }) => {
  startCanvas('--also', 'slow-api');
  await ready(request);
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  const notice = page.locator('.app-down').filter({ hasText: 'npm run dev' });
  await notice.getByRole('button', { name: /^Run npm run dev/ }).click();
  await expect(notice).toContainText('Starting');
  const screen = page.locator('.device iframe').first().contentFrame();
  // The app's own answer from its first request, with no reload asked for.
  await expect(screen.locator('#api')).toHaveText('from the API', { timeout: 20_000 });
});

test('a port named for a script that says nothing is waited for, and no longer', async ({ page, request }) => {
  startCanvas('--also', 'quiet-api@5196');
  await ready(request);
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  const notice = page.locator('.app-down').filter({ hasText: 'npm run dev' });
  await expect(notice).toContainText('will start first, and the app waits for port 5196');
  // Read over any page behind it: an opaque ground, or the quiet lines drop to 2.3:1 on a white one.
  await expect(notice).toHaveCSS('background-color', 'rgb(30, 31, 34)');
  await notice.getByRole('button', { name: /^Run npm run dev/ }).click();
  const screen = page.locator('.device iframe').first().contentFrame();
  // It comes up after 3 s: well before the 15 s a script that says nothing would hold the app without a port.
  await expect(screen.locator('#api')).toHaveText('from the API', { timeout: 12_000 });
});

test('an API that listens before it can answer is waited for at the path named for it', async ({ page, request }) => {
  startCanvas('--also', 'warming-api@5196/health');
  await ready(request);
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  const notice = page.locator('.app-down').filter({ hasText: 'npm run dev' });
  await expect(notice).toContainText('the app waits for port 5196 to answer /health');
  await notice.getByRole('button', { name: /^Run npm run dev/ }).click();
  const screen = page.locator('.device iframe').first().contentFrame();
  await expect(screen.locator('#api')).toHaveText('from the API', { timeout: 15_000 });
  // The app's script itself started only once the API could answer.
  expect(await fs.readFile(path.join(project, '.pids', 'first'), 'utf8')).toBe('from the API');
});

test('what the script runs, with the scripts it calls, is shown whole rather than cut off', async ({
  page,
  request,
}) => {
  const pkg = JSON.parse(await fs.readFile(path.join(project, 'package.json'), 'utf8'));
  pkg.scripts.dev = 'npm run prepare-the-local-database && node dev.mjs';
  pkg.scripts['prepare-the-local-database'] = 'node -e 0 --a-long-flag-to-fill-the-line-well-past-the-notice';
  await fs.writeFile(path.join(project, 'package.json'), JSON.stringify(pkg));
  startCanvas();
  await ready(request);
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  const runs = page.locator('.app-down .app-down-output').filter({ hasText: 'It runs' });
  await expect(runs).toContainText('prepare-the-local-database runs: node -e 0');
  expect(await runs.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test('a script the project does not have is an error at start, and nothing starts', async () => {
  startCanvas('--also', 'nothing');
  const code = await new Promise<number | null>((resolve) => canvas?.once('exit', resolve));
  expect(code).toBe(1);
  expect(stderr).toContain('no script named nothing');
});
