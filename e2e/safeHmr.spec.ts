import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { inspectorStarted, screen } from './helpers.ts';

// Safe mode in front of a Vite app whose hot updates have an address of their own (fixtures/vite-live-path: a `base`
// and a `server.hmr.path`): that one socket goes through, read from the config, and any other is still refused.

const SITE = 5299;
const CANVAS = 4692;
const APP = 4693;
const DRAFTS = 4694;
const fixture = path.resolve('fixtures/vite-live-path');
const main = path.join(fixture, 'main.js');
const original = fs.readFileSync(main, 'utf8');
let vite: ChildProcess;
let canvas: ChildProcess;

const answers = (url: string) =>
  expect
    .poll(
      () =>
        fetch(url).then(
          (r) => r.ok,
          () => false,
        ),
      { timeout: 20_000 },
    )
    .toBe(true);

test.use({ baseURL: `http://localhost:${CANVAS}` });

test.beforeAll(async () => {
  vite = spawn('node', ['node_modules/vite/bin/vite.js', fixture, '--port', String(SITE)], { stdio: 'ignore' });
  await answers(`http://localhost:${SITE}/shop/`);
  const frames = [{ id: 'f_shop', path: '/shop/', device: 'Laptop', x: 0, y: 0 }];
  fs.mkdirSync(path.join(fixture, '.canvas'), { recursive: true });
  fs.writeFileSync(
    path.join(fixture, '.canvas', 'board.json'),
    JSON.stringify({ version: 2, frames, notes: [], connectors: [] }),
  );
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE}`, '--safe', '--port', String(CANVAS)];
  args.push('--app-port', String(APP), '--draft-port', String(DRAFTS), '--project', fixture);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await answers(`http://localhost:${CANVAS}/__canvas/`);
});

test.afterAll(() => {
  fs.writeFileSync(main, original);
  canvas?.kill();
  vite?.kill();
  fs.rmSync(path.join(fixture, '.canvas'), { recursive: true, force: true });
});

test('hot updates at the address the config gives go through, and another socket is refused', async ({ page }) => {
  const sockets: string[] = [];
  page.on('websocket', (ws) => sockets.push(ws.url().split('?')[0]));
  await page.goto('/__canvas/');
  const title = screen(page, 0).locator('.title');
  await expect(title).toHaveText('Version 1');
  await inspectorStarted(page, 0);
  await title.evaluate(() => Object.assign(window, { kept: true }));

  fs.writeFileSync(main, original.replace('Version 1', 'Version 2'));
  await expect(title).toHaveText('Version 2');
  // It came as a hot update, through the canvas: the page wasn't loaded again, and Vite's client had no need of a way
  // round, straight to the dev server's own port.
  expect(await title.evaluate(() => (window as unknown as { kept?: boolean }).kept)).toBe(true);
  expect(sockets).toEqual([`ws://localhost:${APP}/shop/live`]);
  await expect(page.locator('.safe-notice')).toHaveCount(0);

  // The same protocol at any other address is the app's own socket, and refused.
  const opened = await title.evaluate(
    () =>
      new Promise<boolean>((resolve) => {
        const ws = new WebSocket(`ws://${location.host}/shop/chat`, 'vite-hmr');
        ws.onopen = () => resolve(true);
        ws.onerror = () => resolve(false);
      }),
  );
  expect(opened).toBe(false);
  await expect(page.getByText('/shop/chat')).toBeVisible();
});
