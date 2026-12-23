import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open } from './helpers.ts';

// A board kept in the system's temporary folder can be lost when the system clears it, and the canvas says so.

const PORT = 4476;
const BASE = `http://localhost:${PORT}/__canvas/`;
const notice = (page: Page) => page.getByRole('alert').filter({ hasText: 'temporary folder' });

let canvas: ChildProcess | undefined;
let project: string;
let said = '';

// The last test opens the fixture's own canvas, whose board an earlier spec may have left with other screens.
clearBoardBeforeEach();

test.beforeEach(async () => {
  project = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-tempnote-')));
});
test.afterEach(async () => {
  canvas?.kill('SIGKILL');
  canvas = undefined;
  await fs.rm(project, { recursive: true, force: true });
});

/** A canvas of this test's own in front of `project`, its terminal kept in `said`, once it answers. */
async function start(request: APIRequestContext, ...extra: string[]) {
  said = '';
  canvas = spawn(
    'node',
    [
      path.resolve('bin/canvas.js'),
      '--no-app',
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

test('a project in the temporary folder says so once in the terminal and on the board, until dismissed', async ({
  page,
  request,
}) => {
  await start(request);
  await expect.poll(() => said).toContain('temporary folder');
  expect(said.match(/temporary folder/g)).toHaveLength(1);
  expect(said.split('\n').find((l) => l.includes('temporary folder'))).not.toContain(project);

  await page.goto(BASE);
  await expect(notice(page)).toBeVisible();
  await notice(page).getByRole('button', { name: 'Dismiss' }).click();
  await expect(notice(page)).toBeHidden();
});

test.describe('under /tmp, which Codex can read', () => {
  test.beforeEach(async () => {
    await fs.rm(project, { recursive: true, force: true });
    project = await fs.realpath(await fs.mkdtemp('/tmp/canvas-tempnote-'));
  });

  test('asked for Codex, the terminal and the board say it can read secret files there', async ({ page, request }) => {
    await start(request, '--agent', 'codex');
    await expect.poll(() => said).toContain('secret files');
    await page.goto(BASE);
    await expect(notice(page)).toContainText('can read secret files');
  });

  test('with Claude it is not said, until Codex is chosen on the board', async ({ page, request }) => {
    await start(request);
    await expect.poll(() => said).toContain('temporary folder');
    expect(said).not.toContain('secret files');
    await page.goto(BASE);
    await expect(notice(page)).toBeVisible();
    await expect(notice(page)).not.toContainText('secret files');
    await page.getByRole('tab', { name: 'Claude' }).click();
    await page.getByLabel('Agent').selectOption('codex');
    await expect(notice(page)).toContainText('can read secret files');
  });
});

test('a project anywhere else says nothing of it', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('alert').filter({ hasText: 'temporary folder' })).toHaveCount(0);
});
