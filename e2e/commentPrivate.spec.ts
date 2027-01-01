import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { askTool } from './deployedSite.ts';
import { showComments } from './helpers.ts';
import { expect, test } from './test.ts';

// A comment left before `.canvas/private.json` named something is given to Claude in blocks. Opening its thread, from
// its pin or the list, describes its element again from the live page: readable, but for what is private now. A canvas
// and a project of its own, in front of a page this file serves.

const SITE_PORT = 5378;
const CANVAS = 4776;

const PAGE = `<!doctype html><html><head><title>Account</title><style>
.card { width: 320px; padding: 24px; border: 1px solid #999; font: 16px monospace; }
</style></head><body><h1>Account overview</h1>
<div class="card">Balance of <span class="holder">Jane Okafor</span></div>
<p class="plan">Yearly plan</p></body></html>`;

let site: http.Server;
let canvas: ChildProcess;
let project: string;

test.use({ baseURL: `http://localhost:${CANVAS}` });

test.beforeAll(async () => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-commentprivate-'));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  site = http.createServer((_req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(PAGE));
  await new Promise<void>((resolve) => site.listen(SITE_PORT, '127.0.0.1', resolve));
  const args = ['bin/canvas.js', '--target', `http://localhost:${SITE_PORT}`, '--port', String(CANVAS), '--no-claude'];
  args.push('--app-port', String(CANVAS + 1), '--draft-port', String(CANVAS + 2), '--project', project);
  canvas = spawn('node', args, { stdio: 'ignore' });
  await expect
    .poll(
      () =>
        fetch(`http://localhost:${CANVAS}/__canvas/`).then(
          (r) => r.ok,
          () => false,
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
});

test.afterAll(async () => {
  canvas?.kill();
  site.closeAllConnections();
  site.close();
  await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
});

test('opening a comment left before something was named private gives Claude what is not private', async ({
  page,
  request,
  baseURL,
}) => {
  await request.post('/__canvas/api/board/saved', {
    data: { version: 2, frames: [{ id: 'p0', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  });
  await page.goto('/__canvas/');
  const live = page.locator('.device > iframe').first().contentFrame();
  await expect(live.locator('h1')).toHaveText('Account overview');

  const box = page.getByRole('textbox', { name: 'Comment' });
  const comment = async (selector: string, body: string) => {
    await page.keyboard.press('c');
    await live.locator(selector).click({ position: { x: 4, y: 4 } });
    await box.fill(body);
    await box.press('ControlOrMeta+Enter');
    await expect(box).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('v');
  };
  await comment('.card', 'Tighten this card');
  await comment('.plan', 'Say what it costs');

  const threads = async () => {
    const answer = await askTool(baseURL, 'list_comments');
    return JSON.parse((answer.content as { text: string }[])[0].text).threads;
  };
  const given = async () => JSON.stringify(await threads());
  await expect.poll(given).toContain('Balance of Jane Okafor');

  // Named by hand, as a person would, with the board open.
  await fs.mkdir(path.join(project, '.canvas'), { recursive: true });
  await fs.writeFile(path.join(project, '.canvas', 'private.json'), JSON.stringify({ selectors: ['.holder'] }));
  await expect.poll(given).not.toMatch(/Balance|Jane|Okafor|Yearly/);

  // From its pin.
  const pin = page.locator('.comment-pin[data-thread]');
  await expect(pin).toHaveCount(2);
  await expect(async () => {
    await page
      .getByRole('button', { name: /Tighten this card/ })
      .first()
      .click();
    await expect.poll(given, { timeout: 3000 }).toContain('Balance of ████ ██████');
  }).toPass();
  expect(await given()).not.toMatch(/Jane|Okafor|Yearly/);

  // From the list.
  await showComments(page);
  await page.locator('.app > .panel').getByText('Say what it costs').click();
  await expect.poll(given).toContain('Yearly plan');
  expect(await given()).not.toMatch(/Jane|Okafor/);

  // The words, who wrote them and when stay as they were, and nothing was asked of Claude.
  const kept = (await (await request.get('/__canvas/api/comments')).json()).threads;
  expect(kept.map((t: { messages: { body: string }[] }) => t.messages.length)).toEqual([1, 1]);
  expect(kept.some((t: { askedClaude?: unknown }) => t.askedClaude)).toBe(false);
});
