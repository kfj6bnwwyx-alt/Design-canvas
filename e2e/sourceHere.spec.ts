import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page, test } from '@playwright/test';
import { DeployedSite, editState, pictureIsVisitors, sendPadding, useCanvas, waitsForDeploy } from './deployedSite.ts';
import { inspectorStarted, screenSettled } from './helpers.ts';

// Claude on a deployed site's source (`--source-here`, SPEC.md "Claude from the board"): a canvas with the option and
// ones without it, in front of a site this file serves. The site is at an address of this machine that the canvas
// doesn't know for one, so it stands for any site elsewhere. `claude` is fixtures/fake-claude.mjs.

const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
const SITE = 5240 + W;
const WITHOUT = 4550 + 4 * W;
const WITH = 4554 + 4 * W;
const STOPPED = 4558 + 4 * W;

const site = new DeployedSite(SITE);
const target = `http://0.0.0.0:${SITE}`;

test.setTimeout(60_000);

test.beforeAll(() => site.listen());
test.afterAll(() => site.close());

async function openClaude(page: Page) {
  await page.goto('/__canvas/');
  await inspectorStarted(page, 0);
  await page.getByRole('tab', { name: 'Claude' }).click();
}

const REFUSAL = 'start the canvas with --source-here';
const panel = (page: Page) => page.locator('.claude-panel');
const box = (page: Page) => page.getByRole('textbox', { name: 'Message Claude' });
const notice = (page: Page) => page.getByRole('alert').filter({ hasText: 'which you said deploys to' });
const turn = (page: Page, prompt: string) => page.locator('.claude-turn', { hasText: prompt });

/** A `.canvas/` as a clone might bring it, saying yes in every file it can. */
async function plant(project: string, more: Record<string, unknown> = {}) {
  await fs.mkdir(path.join(project, '.canvas'));
  const yes = JSON.stringify({ sourceHere: true, 'source-here': true, ...more });
  for (const file of ['board.json', 'config.json', 'settings.json', 'claude.json'])
    await fs.writeFile(path.join(project, '.canvas', file), file === 'board.json' ? '{}' : yes);
}

/** How the command ends, given a line it shouldn't start on. */
const refusedLine = (args: string[]) =>
  promisify(execFile)('node', ['bin/canvas.js', ...args], { timeout: 20_000 }).then(
    () => ({ code: 0, stderr: '' }),
    (err: { code: number; stderr: string }) => ({ code: err.code, stderr: err.stderr }),
  );

test('the canvas doesn’t start with the option where it can’t mean anything, and says why in one line', async () => {
  for (const [args, says] of [
    [['--target', `http://localhost:${SITE}`], 'is this machine'],
    [['--no-app'], '--no-app has none'],
    [['--target', target, '--no-claude'], '--no-claude turns that off'],
    [['--target', target, '--agent', 'codex'], 'not --agent codex'],
    [['--target', target, '--project', '/'], 'home or root folder'],
  ] as const) {
    const { code, stderr } = await refusedLine([...args, '--source-here']);
    expect(code).toBe(1);
    expect(stderr).toContain(says);
    expect(stderr.trim().split('\n')).toHaveLength(1);
  }
});

test.describe('without the option', () => {
  useCanvas(site, WITHOUT, [target], (project) => plant(project));

  test('Claude is refused, whatever the project’s files say, and the message names the option', async ({ page }) => {
    await openClaude(page);
    await expect(panel(page).locator('.claude-empty')).toContainText(REFUSAL);
    await expect(box(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
    const asked = await page.request.post('/__canvas/api/claude/ask', { data: { prompt: 'hello', mode: 'change' } });
    expect(asked.ok()).toBe(false);
  });
});

test.describe('without the option, with a conversation saved', () => {
  const turns = [{ id: 't1', prompt: 'tidy the header', mode: 'change', status: 'done', parts: [] }];
  useCanvas(site, STOPPED, [target], (project) => plant(project, { turns }));

  test('the panel says why there is no box to write in', async ({ page }) => {
    await openClaude(page);
    await expect(turn(page, 'tidy the header')).toBeVisible();
    await expect(panel(page).locator('.claude-log')).toContainText(REFUSAL);
    await expect(box(page)).toHaveCount(0);
  });
});

/** A tool call as a connected session makes it, over the canvas's MCP server. */
async function callTool(baseURL: string | undefined, name: string, args: Record<string, unknown>) {
  const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
  const client = new Client({ name: 'e2e', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${baseURL}/__canvas/mcp`)));
  const answer = await client.callTool({ name, arguments: args });
  await client.close();
  expect(answer.isError).toBeFalsy();
}

/**
 * A draft that asks the app, in every way a page without scripts can, for a path that says what it was written with,
 * and for what the site's own page loads. `app` is the app's origin; a path alone goes there too, by a redirect.
 */
const talkingDraft = (app: string) => {
  const said = (how: string) => `/what-i-read-${how}`;
  const full = (how: string) => `${app}${said(how)}`;
  return `<!doctype html><html><head>
<meta name="referrer" content="no-referrer">
<link rel="stylesheet" href="${app}/app.css?what-i-read-query">
<link rel="stylesheet" href="${said('stylesheet')}">
<link rel="stylesheet" href="${full('crossorigin')}" crossorigin>
<link rel="preload" as="image" href="${full('preload')}">
<link rel="preload" as="fetch" href="${full('preload-fetch')}" crossorigin>
<link rel="prefetch" href="${full('prefetch')}">
<link rel="icon" href="${full('icon')}">
<style>
@import url("${full('import')}");
@font-face { font-family: Said; src: url("${full('font')}"); }
body { background-image: url("${full('background')}"); font-family: Said; }
</style></head><body>
<p class="from-app">Styled by the app</p>
<img src="/shown.svg" alt="">
<img src="${said('image')}" alt="">
<img src="${full('no-referrer')}" referrerpolicy="no-referrer" alt="">
<img src="${full('anonymous')}" crossorigin="anonymous" alt="">
<img srcset="${full('srcset')} 1x, ${full('srcset-dense')} 2x" alt="">
<svg width="10" height="10"><image href="${full('svg')}" width="10" height="10"/></svg>
<video poster="${full('poster')}" src="${full('video')}"></video>
<input type="image" src="${full('input')}" alt="">
</body></html>`;
};

test.describe('with --source-here', () => {
  useCanvas(site, WITH, [target, '--source-here']);

  test.beforeEach(({ request }) => request.post('/__canvas/api/claude/clear', { data: {} }));

  test('says what it changes and where that shows, and runs what is asked', async ({ page }) => {
    await openClaude(page);
    await expect(notice(page)).toContainText(`deploys to 0.0.0.0:${SITE}. Changes show there after a deploy.`);
    await expect(notice(page)).toContainText('Claude changes the folder "canvas-e2e-deployed-');
    await box(page).fill('hello there');
    await box(page).press('Enter');
    await expect(turn(page, 'hello there')).toContainText('You said: hello there');
  });

  test('a sent edit goes to Claude, waits for a deploy, and is verified once the site shows it', async ({ page }) => {
    await sendPadding(page);
    await page.getByRole('tab', { name: 'Claude' }).click();
    // The run was given the edit.
    await expect(panel(page).locator('.claude-turn')).toContainText('got ');
    await page.getByRole('tab', { name: 'Design' }).click();
    await waitsForDeploy(page, site);
  });

  test('Claude’s picture of a page is a visitor’s, with none of the cookies the canvas keeps', async ({
    page,
    baseURL,
  }) => {
    await pictureIsVisitors(page, site, baseURL);
  });

  test('a draft gets from the site only what the site’s own pages have loaded', async ({ page, baseURL }) => {
    const app = `http://localhost:${WITH + 1}`;
    const sent = new Set<string>();
    page.context().on('request', (request) => {
      const url = new URL(request.url());
      if (url.origin === app && url.pathname.startsWith('/what-i-read-')) sent.add(url.pathname.slice(13));
    });
    await page.goto('/__canvas/');
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);

    await callTool(baseURL, 'draft_screen', { name: 'Talking', html: talkingDraft(app) });
    await inspectorStarted(page, 1);
    const draft = page.locator('.device iframe').nth(1).contentFrame();
    await expect(draft.locator('.from-app')).toHaveCSS('color', 'rgb(12, 34, 56)');
    await expect
      .poll(() =>
        draft
          .locator('img')
          .first()
          .evaluate((i: HTMLImageElement) => i.naturalWidth),
      )
      .toBe(20);
    // What a browser does send, which the canvas turns away.
    const ways = ['stylesheet', 'crossorigin', 'image', 'no-referrer', 'anonymous', 'background', 'poster', 'svg'];
    for (const how of [...ways, 'import', 'font', 'srcset', 'input']) await expect.poll(() => [...sent]).toContain(how);
    await screenSettled(page, 1);
    // Claude's picture of the draft asks from a browser of its own.
    await callTool(baseURL, 'screenshot_page', { page: '/__canvas-draft/talking' });

    expect(site.asked.filter((url) => url.includes('what-i-read'))).toEqual([]);
    expect(site.referers.filter((from) => from.includes('draft'))).toEqual([]);
  });

  test('a draft drawn over a page no screen has shown has that page’s fonts and backgrounds', async ({
    page,
    baseURL,
  }) => {
    await page.goto('/__canvas/');
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);
    site.asked = [];

    await callTool(baseURL, 'draft_screen', {
      name: 'Priced',
      from_page: '/pricing',
      selector: 'p.plan',
      element_html: '<p class="plan">Pro</p>',
    });
    await inspectorStarted(page, 1);
    const draft = page.locator('.device iframe').nth(1).contentFrame();
    await expect(draft.locator('.plan')).toHaveText('Pro');
    const loaded = () =>
      draft
        .locator(':root')
        .evaluate(() => [...document.fonts].some((f) => f.family === 'Priced' && f.status === 'loaded'));
    await expect.poll(loaded).toBe(true);
    // Read by the canvas and then loaded by the draft, never with the query the site wrote.
    await expect.poll(() => site.asked).toEqual(expect.arrayContaining(['/pricing.css', '/face.ttf', '/tile.svg']));
    expect(site.asked.filter((url) => url.includes('?'))).toEqual([]);
  });

  test('a draft drawn over a page under a folder has what the page names beside itself', async ({ page, baseURL }) => {
    await page.goto('/__canvas/');
    await inspectorStarted(page, 0);
    await screenSettled(page, 0);
    site.asked = [];

    await callTool(baseURL, 'draft_screen', {
      name: 'Post',
      from_page: '/blog/post.html',
      selector: 'p.plan',
      element_html: '<p class="plan">Pro</p>',
    });
    await inspectorStarted(page, 1);
    const draft = page.locator('.device iframe').nth(1).contentFrame();
    await expect(draft.locator('h1')).toHaveCSS('color', 'rgb(12, 34, 56)');
    const width = (name: string) => () => draft.locator(name).evaluate((img: HTMLImageElement) => img.naturalWidth);
    await expect.poll(width('img.plain')).toBe(12);
    await expect.poll(width('img.set')).toBe(14);
    const fonts = () =>
      draft.locator(':root').evaluate(() => [...document.fonts].map((f) => `${f.family} ${f.status}`));
    await expect.poll(fonts).toContain('Posted loaded');
    expect(site.asked).toEqual(expect.arrayContaining(['/blog/img/b.svg', '/blog/fonts/face.ttf']));
    expect(site.asked.filter((url) => url.includes('__canvas'))).toEqual([]);
  });

  test('a run can’t have the site asked for a page the board and the routes don’t name', async ({ page }) => {
    await openClaude(page);
    await box(page).fill('look for a page nobody showed');
    await box(page).press('Enter');
    const said = turn(page, 'look for a page nobody showed');
    await expect(said).toContainText("screenshot_page /what-i-read isn't a page the board shows");
    await expect(said).toContainText("add_screen /what-i-read-too isn't a page the board shows");
    expect(site.asked.filter((url) => url.includes('what-i-read'))).toEqual([]);
    await expect(editState(page)).toHaveCount(0);
  });
});
