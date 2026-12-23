import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { inspectorStarted, screen } from './helpers.ts';

// A site under review whose scripts set `location` to its own full address: the screen stays in the canvas.

const SITE_PORT = 5198;
const SITE = `http://localhost:${SITE_PORT}`;
// The same server under another name is another site, which the canvas leaves to go where it says.
const ELSEWHERE = `http://127.0.0.1:${SITE_PORT}`;
const PORT = 4596;
const APP = `http://localhost:${PORT + 1}`;

const button = (id: string, script: string) => `<button id="${id}" onclick="${script}">${id}</button>`;
const PAGES: Record<string, string> = {
  '/': [
    '<h1>Home</h1>',
    button('assign', `location.href='${SITE}/about?from=assign#top'`),
    button('replace', `location.replace('${SITE}/about?from=replace')`),
    button('other', `location.assign('${ELSEWHERE}/about?from=other')`),
  ].join(''),
  '/about': '<h1>About</h1>',
  // Sent on by a script of its own as it loads, before the page has finished.
  '/early': `<script>location.href='${SITE}/about?from=early'</script><h1>Early</h1>`,
};

let site: http.Server;
let canvas: ChildProcess;
let project: string;

test.beforeAll(async () => {
  site = http.createServer((req, res) => {
    const body = PAGES[(req.url ?? '/').split('?')[0]] ?? '<h1>None</h1>';
    res
      .writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      .end(`<!doctype html><html><head></head><body>${body}</body></html>`);
  });
  await new Promise<void>((resolve) => site.listen(SITE_PORT, resolve));
});
test.afterAll(() => {
  site.close();
});

// A canvas and a board for each test: a screen a script moves is saved where it went, which the next test mustn't get.
test.beforeEach(async ({ request }) => {
  project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-review-'));
  canvas = spawn(
    'node',
    [
      'bin/canvas.js',
      '--review',
      '--target',
      SITE,
      '--port',
      String(PORT),
      '--app-port',
      String(PORT + 1),
      '--draft-port',
      String(PORT + 2),
      '--project',
      project,
    ],
    { stdio: 'ignore' },
  );
  await expect
    .poll(() =>
      request.get(`http://localhost:${PORT}/__canvas/api/config`).then(
        (r) => r.ok(),
        () => false,
      ),
    )
    .toBe(true);
});
test.afterEach(async () => {
  const gone = new Promise((resolve) => canvas.once('exit', resolve));
  canvas.kill('SIGKILL');
  await gone;
  await fs.rm(project, { recursive: true, force: true });
});

const address = (page: Page) =>
  screen(page, 0)
    .locator(':root')
    .evaluate(() => location.href);

// Clicked once the call has returned: a click that takes the frame to another document can lose Playwright's answer,
// and it then looks for the button again in the page it went to.
const press = (page: Page, id: string) =>
  screen(page, 0)
    .locator(`#${id}`)
    .evaluate((el: HTMLElement) => void setTimeout(() => el.click()));

async function home(page: Page) {
  await page.goto(`http://localhost:${PORT}/__canvas/`);
  await expect(screen(page, 0).locator('h1')).toHaveText('Home');
  await inspectorStarted(page, 0);
}

for (const [how, landed] of [
  ['assign', `${APP}/about?from=assign#top`],
  ['replace', `${APP}/about?from=replace`],
]) {
  test(`a script that goes to the site's full address with ${how} stays in the canvas`, async ({ page }) => {
    await home(page);
    await press(page, how);
    await expect(screen(page, 0).locator('h1')).toHaveText('About');
    expect(await address(page)).toBe(landed);
    await inspectorStarted(page, 0);
  });
}

test('a script that goes to another site is left alone', async ({ page }) => {
  await home(page);
  await press(page, 'other');
  await expect(screen(page, 0).locator('h1')).toHaveText('About');
  expect(await address(page)).toBe(`${ELSEWHERE}/about?from=other`);
});

test('a script that goes there while the page is still loading stays too', async ({ page }) => {
  await home(page);
  await screen(page, 0)
    .locator(':root')
    .evaluate(() => location.assign('/early'));
  await expect(screen(page, 0).locator('h1')).toHaveText('About');
  expect(await address(page)).toBe(`${APP}/about?from=early`);
});
