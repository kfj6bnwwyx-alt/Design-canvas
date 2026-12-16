import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

// A second canvas on a project the fixture canvas (4410) already has open says so, with the first one's address.

const PORT = 4620;
const BASE = `http://localhost:${PORT}/__canvas/`;
const FOLDER = path.resolve('fixtures/vite-react/.canvas');
const notice = (page: Page) => page.getByRole('alert').filter({ hasText: 'already open on this project' });

let canvas: ChildProcess | undefined;
let said = '';
const stale = path.join(FOLDER, 'running-2147483000.json');
const silent = path.join(FOLDER, `running-${process.pid}.json`);

test.afterEach(async () => {
  canvas?.kill('SIGTERM');
  canvas = undefined;
  await fs.rm(stale, { force: true });
  await fs.rm(silent, { force: true });
});

async function startSecond(request: import('@playwright/test').APIRequestContext) {
  said = '';
  canvas = spawn(
    'node',
    [
      path.resolve('bin/canvas.js'),
      '--target',
      'http://localhost:5174',
      '--port',
      String(PORT),
      '--app-port',
      String(PORT + 1),
      '--draft-port',
      String(PORT + 2),
      '--project',
      path.resolve('fixtures/vite-react'),
    ],
    { stdio: ['ignore', 'pipe', 'ignore'] },
  );
  canvas.stdout?.on('data', (d) => {
    said += String(d);
  });
  await expect
    .poll(() =>
      request.get(`${BASE}api/config`).then(
        (r) => r.ok(),
        () => false,
      ),
    )
    .toBe(true);
}

test('a canvas started on a project another canvas has open says so, in the terminal and on the board', async ({
  page,
  request,
}) => {
  await startSecond(request);
  await expect.poll(() => said).toContain('already open on this project');
  expect(said).toContain('http://localhost:4410/');
  expect(said.split('\n').find((l) => l.includes('already open'))).not.toContain(path.resolve('.'));

  await page.goto(BASE);
  await expect(notice(page)).toContainText('http://localhost:4410/');
  await notice(page).getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice(page)).toBeHidden();

  // It started anyway, and left an entry of its own with no path in it, which goes when it does.
  const entries = (await fs.readdir(FOLDER)).filter((n) => /^running-\d+\.json$/.test(n));
  expect(entries.length).toBeGreaterThanOrEqual(2);
  const mine = JSON.parse(await fs.readFile(path.join(FOLDER, `running-${canvas?.pid}.json`), 'utf8'));
  expect(mine).toMatchObject({ pid: canvas?.pid, port: PORT });
  expect(JSON.stringify(mine)).not.toContain('/');
  canvas?.kill('SIGTERM');
  await expect
    .poll(() =>
      fs.access(path.join(FOLDER, `running-${canvas?.pid}.json`)).then(
        () => true,
        () => false,
      ),
    )
    .toBe(false);
});

test('a stale file, or a process id alone, is not another canvas', async ({ page, request }) => {
  // A process that is gone, and a live one (this test's) on a port nothing answers on.
  await fs.writeFile(stale, JSON.stringify({ pid: 2147483000, port: 4410, startedAt: 1 }));
  await fs.writeFile(silent, JSON.stringify({ pid: process.pid, port: 4479, startedAt: 1 }));
  await startSecond(request);
  await page.goto(BASE);
  // Only the fixture canvas is told: one other canvas, at its own address.
  await expect(notice(page)).toContainText(
    'Another canvas is already open on this project, at http://localhost:4410/.',
  );
  expect(await notice(page).textContent()).not.toContain('4479');
  await expect
    .poll(() =>
      fs.access(stale).then(
        () => true,
        () => false,
      ),
    )
    .toBe(false);
});
