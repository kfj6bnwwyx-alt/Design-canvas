import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { inspectorStarted, screen } from './helpers.ts';

// Safe mode in front of a Vite app whose hot updates have an address of their own: that one socket goes through, read
// from the config (fixtures/vite-live-path: a `base` and a `server.hmr.path`) or from the dev script
// (fixtures/vite-cli-base: `vite --base /store/`), and any other is still refused.

const APPS = [
  {
    where: 'at the address the config gives',
    folder: 'fixtures/vite-live-path',
    args: [],
    page: '/shop/',
    socket: '/shop/live',
    ports: { site: 5299, canvas: 4692, app: 4693, drafts: 4694 },
  },
  {
    where: 'under a base the dev script gives',
    folder: 'fixtures/vite-cli-base',
    args: ['--base', '/store/'],
    page: '/store/',
    socket: '/store/',
    ports: { site: 5298, canvas: 4695, app: 4697, drafts: 4698 },
  },
];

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

for (const { where, folder, args: viteArgs, page: at, socket, ports } of APPS) {
  test.describe(where, () => {
    const fixture = path.resolve(folder);
    const main = path.join(fixture, 'main.js');
    const original = fs.readFileSync(main, 'utf8');
    let vite: ChildProcess;
    let canvas: ChildProcess;

    test.use({ baseURL: `http://localhost:${ports.canvas}` });

    test.beforeAll(async () => {
      vite = spawn('node', ['node_modules/vite/bin/vite.js', fixture, '--port', String(ports.site), ...viteArgs], {
        stdio: 'ignore',
      });
      await answers(`http://localhost:${ports.site}${at}`);
      const frames = [{ id: 'f_shop', path: at, device: 'Laptop', x: 0, y: 0 }];
      fs.mkdirSync(path.join(fixture, '.canvas'), { recursive: true });
      fs.writeFileSync(
        path.join(fixture, '.canvas', 'board.json'),
        JSON.stringify({ version: 2, frames, notes: [], connectors: [] }),
      );
      const args = [
        'bin/canvas.js',
        '--target',
        `http://localhost:${ports.site}`,
        '--safe',
        '--port',
        String(ports.canvas),
      ];
      args.push('--app-port', String(ports.app), '--draft-port', String(ports.drafts), '--project', fixture);
      canvas = spawn('node', args, { stdio: 'ignore' });
      await answers(`http://localhost:${ports.canvas}/__canvas/`);
    });

    test.afterAll(() => {
      fs.writeFileSync(main, original);
      canvas?.kill();
      vite?.kill();
      fs.rmSync(path.join(fixture, '.canvas'), { recursive: true, force: true });
    });

    test('hot updates go through, and another socket is refused', async ({ page }) => {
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
      expect(sockets).toEqual([`ws://localhost:${ports.app}${socket}`]);
      await expect(page.locator('.safe-notice')).toHaveCount(0);

      // The same protocol at any other address is the app's own socket, and refused.
      const opened = await title.evaluate(
        (_, chat) =>
          new Promise<boolean>((resolve) => {
            const ws = new WebSocket(`ws://${location.host}${chat}`, 'vite-hmr');
            ws.onopen = () => resolve(true);
            ws.onerror = () => resolve(false);
          }),
        `${at}chat`,
      );
      expect(opened).toBe(false);
      await expect(page.getByText(`${at}chat`)).toBeVisible();
    });
  });
}
