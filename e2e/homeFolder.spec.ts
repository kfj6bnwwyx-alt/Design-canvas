import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { addFromMenu } from './helpers.ts';

const PORT = 4415;
const BASE = `http://localhost:${PORT}/__canvas/`;

let canvas: ChildProcess | undefined;
let home: string;

test.beforeEach(async () => {
  home = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-home-')));
});
test.afterEach(async () => {
  canvas?.kill('SIGKILL');
  await fs.rm(home, { recursive: true, force: true });
});

/** A canvas started from `home`, which is also its home folder, with `--project` or without. */
async function start(project: string[], request: import('@playwright/test').APIRequestContext) {
  canvas = spawn(
    'node',
    [
      path.resolve('bin/canvas.js'),
      '--no-app',
      '--port',
      String(PORT),
      '--app-port',
      String(PORT + 10),
      '--draft-port',
      String(PORT + 20),
      ...project,
    ],
    { cwd: home, stdio: 'ignore', env: { ...process.env, HOME: home } },
  );
  await expect
    .poll(() =>
      request.get(`${BASE}api/config`).then(
        (r) => r.ok(),
        () => false,
      ),
    )
    .toBe(true);
}

const exists = (file: string) =>
  fs.access(file).then(
    () => true,
    () => false,
  );

test('a canvas started in the home folder with no --project saves nothing there, and says so on the board', async ({
  page,
  request,
}) => {
  await start([], request);
  await page.goto(BASE);
  await expect(page.getByRole('status').filter({ hasText: 'home or root folder' })).toBeVisible();

  // The board still works: it is only not kept.
  await addFromMenu(page, 'Note');
  await expect(page.locator('.note')).toHaveCount(1);
  const saved = await request.post(`${BASE}api/board/saved`, { data: { frames: [], notes: [] } });
  expect(saved.ok()).toBe(false);
  expect(await exists(path.join(home, '.canvas'))).toBe(false);
});

test('the same folder named with --project is kept as asked', async ({ page, request }) => {
  await start(['--project', home], request);
  await page.goto(BASE);
  await expect(page.getByRole('status').filter({ hasText: 'home or root folder' })).toHaveCount(0);
  const saved = await request.post(`${BASE}api/board/saved`, { data: { frames: [], notes: [] } });
  expect(saved.ok()).toBe(true);
  expect(await exists(path.join(home, '.canvas', 'board.json'))).toBe(true);
});
