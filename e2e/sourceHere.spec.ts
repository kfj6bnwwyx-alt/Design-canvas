import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, type Page, test } from '@playwright/test';
import { DeployedSite, editState, pictureIsVisitors, sendPadding, useCanvas, waitsForDeploy } from './deployedSite.ts';
import { inspectorStarted } from './helpers.ts';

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
