import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  bumpHeaderFont,
  chooseRun,
  clearBoardBeforeEach,
  clearComments,
  connectClaude,
  open,
  openClaude,
  runButton,
  screen,
  screenSettled,
  showComments,
} from './helpers.ts';
import { type APIRequestContext, expect, type Locator, type Page, test } from './test.ts';

clearBoardBeforeEach();

// Edits sent by an earlier run stay in the canvas's queue and in the list, which these flows count.
// Nor are this file's left behind for the flows after it, which take the first edit waiting as their own.
const withdrawEdits = async ({ request }: { request: APIRequestContext }) => {
  const held: { id: string }[] = await request.get('/__canvas/api/edits').then((r) => r.json());
  if (held.length) await request.post('/__canvas/api/edits/withdraw', { data: { ids: held.map((e) => e.id) } });
};
test.beforeEach(withdrawEdits);
test.afterEach(withdrawEdits);

/** The most events the list shows (`SHOWN` in src/shell/useActivity.ts). */
const SHOWN = 100;
const LOG = 'fixtures/vite-react/.canvas/activity.jsonl';
const claude = (page: Page) => page.locator('.claude-side');
const toggle = (page: Page) => claude(page).getByRole('button', { name: /^Activity/ });
const list = (page: Page) => page.locator('.claude-side .activity');
const conversation = (page: Page) => page.locator('.claude-log');
const message = (page: Page) => page.getByLabel('Message Claude');
const rows = (page: Page) => page.locator('.activity-list li');
const screens = (page: Page) => page.locator('.device');
const logBytes = () => (fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '');
const run = (page: Page, prompt: string) =>
  page.request.post('/__canvas/api/claude/ask', { data: { prompt, mode: 'change' } });

test.beforeEach(({ request }) => request.post('/__canvas/api/claude/clear', { data: {} }));
test.afterEach(({ request }) => request.post('/__canvas/api/claude/clear', { data: {} }));

/** The board with Claude's panel showing. */
async function openBoth(page: Page) {
  await open(page);
  await openClaude(page);
}

/** An event the panel hears of: an edit made and sent, with Activity showing or not. */
async function sendAnEdit(page: Page) {
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
}

test('Activity is a button on Claude’s panel, and takes the conversation’s place', async ({ page }) => {
  await openBoth(page);
  await expect(page.locator('aside.panel .activity')).toHaveCount(0);
  await expect(toggle(page)).toHaveAccessibleName('Activity');
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(list(page)).toHaveCount(0);
  await expect(conversation(page)).toBeVisible();

  await sendAnEdit(page);
  await expect(toggle(page)).toHaveAccessibleName('Activity, 1 new');
  await expect(page.locator('.activity-new')).toHaveText('1');

  await toggle(page).click();
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(toggle(page)).toHaveAccessibleName('Activity');
  await expect(rows(page).first()).toContainText('sent: font-size 14px → 24px');
  await expect(conversation(page)).toBeHidden();
  await expect(message(page)).toBeVisible();

  await toggle(page).click();
  await expect(list(page)).toHaveCount(0);
  await expect(conversation(page)).toBeVisible();
  await expect(toggle(page)).toBeFocused();

  // Esc in the list: back, with the focus on the button, and the board keeps what's chosen.
  await toggle(page).click();
  await page.getByRole('radio', { name: 'This page' }).click();
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await expect(toggle(page)).toBeFocused();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await toggle(page).click();
  await expect(page.getByRole('radio', { name: 'This page' })).toBeChecked();
});

test('a press in the list keeps the focus there: Esc goes back and ⌫ deletes nothing', async ({ page }) => {
  await openBoth(page);
  await sendAnEdit(page);
  await page.locator('.device-label').first().click();
  const chosen = page.locator('.device.is-selected');
  await expect(chosen).toHaveCount(1);
  const count = await screens(page).count();
  // A row, and the bare strip beside the heading.
  for (const spot of [() => rows(page).first(), () => list(page).getByRole('heading', { name: 'Activity' })]) {
    await toggle(page).click();
    await spot().click();
    await expect(list(page)).toBeFocused();
    await page.keyboard.press('Backspace');
    await expect(screens(page)).toHaveCount(count);
    await page.keyboard.press('Escape');
    await expect(list(page)).toHaveCount(0);
    await expect(toggle(page)).toBeFocused();
    await expect(chosen).toHaveCount(1);
  }
  // Clear goes as it's pressed, and leaves the focus in the list too.
  await toggle(page).click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(list(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(list(page)).toHaveCount(0);
  await expect(chosen).toHaveCount(1);
});

test('the focus on the Activity button goes to the panel as a yes disables it', async ({ page }) => {
  await openBoth(page);
  await toggle(page).click();
  await expect(toggle(page)).toBeFocused();
  await run(page, 'change the source');
  await expect(toggle(page)).toBeDisabled();
  await expect(claude(page)).toBeFocused();
  await expect(claude(page)).toBeVisible();
  await page.request.post('/__canvas/api/claude/stop', { data: {} });
});

test('what’s typed and the place in the conversation are there after Activity', async ({ page }) => {
  await openBoth(page);
  for (let i = 0; i < 3; i++) await run(page, `say ${i} ${'and more '.repeat(80)}`);
  await expect(page.locator('.claude-turn')).toHaveCount(3);
  await expect(page.locator('.claude-note')).toHaveCount(0);
  await message(page).fill('half a thought');
  const top = () => conversation(page).evaluate((el) => el.scrollTop);
  await conversation(page).evaluate((el) => (el.scrollTop = 40));
  await toggle(page).click();
  await expect(conversation(page)).toBeHidden();
  await toggle(page).click();
  await expect(conversation(page)).toBeVisible();
  expect(await top()).toBe(40);
  await expect(message(page)).toHaveValue('half a thought');
});

test('sending a message goes back to the conversation', async ({ page }) => {
  await openBoth(page);
  await toggle(page).click();
  await expect(conversation(page)).toBeHidden();
  await message(page).fill('hello there');
  await message(page).press('Enter');
  await expect(conversation(page)).toBeVisible();
  await expect(list(page)).toHaveCount(0);
  await expect(page.locator('.claude-text')).toHaveText('You said: hello there');
});

for (const [what, prompt, card] of [
  ['a yes', 'change the source', '.claude-approval'],
  ['a question', 'ask me', '.claude-asks'],
]) {
  test(`${what} Claude waits for comes up over Activity, and can't be covered`, async ({ page }) => {
    await openBoth(page);
    // A screen chosen on the board, and the focus in the list: a ⌫ that went to the board would delete it.
    await sendAnEdit(page);
    await page.locator('.device-label').first().click();
    const count = await screens(page).count();
    await toggle(page).click();
    await page.getByRole('button', { name: 'Clear', exact: true }).focus();
    await run(page, prompt);
    await expect(claude(page).locator(card)).toBeVisible();
    await expect(list(page)).toHaveCount(0);
    await expect(toggle(page)).toBeDisabled();
    await expect(toggle(page)).toHaveAttribute('title', 'Answer Claude first');
    // The focus that was in the list went to the panel, where ⌫ deletes nothing.
    await page.keyboard.press('Backspace');
    await expect(screens(page)).toHaveCount(count);
    await page.request.post('/__canvas/api/claude/stop', { data: {} });
    await expect(claude(page).locator(card)).toHaveCount(0);
    await expect(toggle(page)).toBeEnabled();
  });
}

test('with the panel closed nothing about activity opens it, and what arrived is new until the list shows', async ({
  page,
}) => {
  await openBoth(page);
  await toggle(page).click();
  await claude(page).getByRole('button', { name: 'Close' }).click();
  await expect(claude(page)).toBeHidden();
  await bumpHeaderFont(page, 0);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await expect(claude(page)).toBeHidden();
  const seen = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith('canvas:activity:'));
      return JSON.parse(localStorage.getItem(key ?? '') ?? '{}').seenAt as string;
    });
  const events: { at: string }[] = await page.request.get('/__canvas/api/activity').then((r) => r.json());
  const newest = events
    .map((e) => e.at)
    .sort()
    .at(-1) as string;
  expect(await seen()).not.toBe(newest);
  await openClaude(page);
  await expect(rows(page).first()).toContainText('sent');
  await expect.poll(seen).toBe(newest);
});

test('it starts on the conversation, and what was seen and cleared is kept', async ({ page }) => {
  await openBoth(page);
  await sendAnEdit(page);
  await toggle(page).click();
  await expect(rows(page).first()).toContainText('sent');
  await page.reload();
  await openClaude(page);
  await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
  await expect(conversation(page)).toBeVisible();
  await expect(page.locator('.activity-new')).toHaveCount(0);
});

test('at the panel’s narrowest the header holds the model, the count and Close', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('canvas:panel-sizes', '{"claude":260,"activity":300}'));
  await openBoth(page);
  await chooseRun(claude(page), { model: 'Sonnet', effort: 'Extra high' });
  await sendAnEdit(page);
  await expect(page.locator('.activity-new')).toHaveText('1');
  const head = page.locator('.claude-head');
  expect(await head.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  const side = await claude(page).boundingBox();
  const close = await claude(page).getByRole('button', { name: 'Close' }).boundingBox();
  const button = await toggle(page).boundingBox();
  const picker = await runButton(claude(page)).boundingBox();
  if (!side || !close || !button || !picker) throw new Error('not drawn');
  expect(side.width).toBe(260);
  expect(picker.x + picker.width).toBeLessThanOrEqual(button.x);
  expect(button.x + button.width).toBeLessThanOrEqual(close.x);
  expect(close.x + close.width).toBeLessThanOrEqual(side.x + side.width);
});

test('Clear hides what is listed and Show earlier brings it back, and the log on disk is untouched', async ({
  page,
}) => {
  await openBoth(page);
  await sendAnEdit(page);
  await toggle(page).click();
  await expect(rows(page).first()).toContainText('sent');
  const before = logBytes();
  const listed = await rows(page).count();
  expect(before).not.toBe('');
  const served = () => page.request.get('/__canvas/api/activity').then((r) => r.json());
  const eventsBefore = (await served()).length;

  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText('Nothing since you cleared it.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Clear', exact: true })).toHaveCount(0);
  expect(logBytes()).toBe(before);
  expect((await served()).length).toBe(eventsBefore);

  // A later event is listed alone; it is cleared from view with the rest on another Clear.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('withdrawn');

  // The clearing is the browser's, kept for the project.
  await page.reload();
  await openClaude(page);
  await toggle(page).click();
  await expect(rows(page)).toHaveCount(1);

  await page.getByRole('button', { name: 'Show earlier' }).click();
  // Earlier runs leave their events in the log, so the list may have been full already.
  await expect(rows(page)).toHaveCount(Math.min(listed + 1, SHOWN));
  await expect(page.getByRole('button', { name: 'Show earlier' })).toHaveCount(0);
});

test('clearing zeroes the count', async ({ page }) => {
  await openBoth(page);
  await sendAnEdit(page);
  await expect(page.locator('.activity-new')).toHaveText('1');
  await toggle(page).click();
  const thisPage = page.getByRole('radio', { name: 'This page' });
  await thisPage.click();
  await page.getByRole('button', { name: 'Clear', exact: true }).click();
  await toggle(page).click();
  await expect(page.locator('.activity-new')).toHaveCount(0);
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(page.locator('.activity-new')).toHaveText('1');
  // Neither the clearing nor what came after it turned the list back to every page.
  await toggle(page).click();
  await expect(rows(page)).toHaveCount(1);
  await expect(thisPage).toBeChecked();
});

/** Nothing in `el` is wider than it is. */
const fitsAcross = (el: Element) => el.scrollWidth <= el.clientWidth;

/** `part` says `words` and nothing in it is cut off, with the right panel at each of `sizes`. */
async function saysAndFits(page: Page, part: Locator, words: string, sizes: ('Home' | 'End')[]) {
  for (const key of sizes) {
    await page.getByRole('separator', { name: 'Resize the panel' }).press(key);
    await expect(part).toContainText(words);
    expect(await part.evaluate(fitsAcross)).toBe(true);
    await expect(part).not.toContainText('__canvas-draft/');
  }
}

/** An edit to the heading of the draft in screen `i`, which makes that version of its page one with edits. */
async function bumpDraftHeading(page: Page, i: number) {
  await screenSettled(page, i);
  await screen(page, i).locator('.draft-heading').click();
  await expect(page.locator('.sel-name')).toContainText('draft-heading');
  await page.locator('.field[title="font-size"] input').press('Shift+ArrowUp');
}

/** The filter's words take several lines at the panel's narrowest, and its box stands by the first. */
async function boxStandsByFirstLine(page: Page, filter: Locator) {
  await page.getByRole('separator', { name: 'Resize the panel' }).press('Home');
  const line = await filter.evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize) * 1.5);
  const words = await filter.boundingBox();
  const box = await filter.getByRole('checkbox').boundingBox();
  if (!words || !box) throw new Error('not drawn');
  expect(words.height).toBeGreaterThan(line * 2);
  expect(box.y + box.height / 2).toBeLessThan(words.y + line);
}

test.describe('a draft with a long name', () => {
  const DRAFTS = 'fixtures/vite-react/.canvas/drafts';
  const LONG = 'Orderplacedcelebration'.repeat(3).slice(0, 60);
  test.afterEach(async ({ page }) => {
    await clearComments(page);
    await fsp.rm(DRAFTS, { recursive: true, force: true });
  });

  test('a draft with a long name fits the panel at its narrowest and widest', async ({ page }) => {
    await clearComments(page);
    await openBoth(page);
    await sendAnEdit(page);
    const agent = await connectClaude();
    const html = '<!doctype html><title>Placed</title><h1 class="draft-heading">Placed</h1>';
    await agent.callTool({ name: 'draft_screen', arguments: { name: LONG, html } });
    await expect(screen(page, 1).locator('.draft-heading')).toBeVisible();
    const anchor = { kind: 'screen', page: `/__canvas-draft/${LONG.toLowerCase()}`, offset: { x: 0.5, y: 0.5 } };
    await page.request.post('/__canvas/api/comments', { data: { anchor, body: 'Roomier, please' } });
    await page.locator('.device-label', { hasText: LONG }).click();
    await toggle(page).click();

    for (const key of ['End', 'Home']) {
      await page.getByRole('separator', { name: "Resize Claude's panel" }).press(key);
      const tabs = list(page).getByRole('radio');
      await expect(tabs).toHaveCount(2);
      for (const tab of await tabs.all()) {
        expect(await tab.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(
          true,
        );
      }
      for (const part of [list(page), page.locator('.activity-list')]) {
        expect(await part.evaluate(fitsAcross)).toBe(true);
      }
      await expect(rows(page).first()).toContainText(`Draft · ${LONG}`);
      await expect(list(page)).not.toContainText('__canvas-draft');
    }

    // The note on a draft's screen gives its file, whose name breaks nowhere either.
    await saysAndFits(page, page.locator('.draft-hint'), `${LONG.toLowerCase()}.html`, ['End', 'Home']);

    // With an edit in each of two versions of the screen, the hint under Send names the draft too.
    await bumpDraftHeading(page, 1);
    await page.locator('.device-label', { hasText: LONG }).click();
    await page.getByRole('button', { name: 'Duplicate as variant' }).click();
    await bumpDraftHeading(page, 2);
    await page.locator('.device-label').nth(2).click();
    const versions = page.locator('.panel .hint', { hasText: 'The other versions of' });
    await saysAndFits(page, versions, `Draft · ${LONG}`, ['End', 'Home']);

    await showComments(page);
    const comments = page.locator('.app > .panel .comments');
    await saysAndFits(page, comments, `Draft · ${LONG}`, ['Home', 'End']);
    await boxStandsByFirstLine(page, comments.locator('.comments-filter'));
    await agent.close();
  });
});

test.describe('where Claude cannot run', () => {
  const PORT = 4770 + 3 * Number(process.env.TEST_PARALLEL_INDEX ?? 0);
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${PORT}` });

  test.beforeAll(async () => {
    project = await fsp.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-activity-'));
    await fsp.writeFile(path.join(project, 'package.json'), '{}');
    const args = ['bin/canvas.js', '--target', 'http://localhost:5174', '--project', project, '--no-claude'];
    const ports = ['--port', String(PORT), '--app-port', String(PORT + 1), '--draft-port', String(PORT + 2)];
    canvas = spawn('node', [...args, ...ports], { stdio: 'ignore' });
    const up = () =>
      fetch(`http://localhost:${PORT}/__canvas/`).then(
        (r) => r.ok,
        () => false,
      );
    await expect.poll(up, { timeout: 20_000 }).toBe(true);
  });
  test.afterAll(async () => {
    canvas?.kill();
    await fsp.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test('the button and the list still work', async ({ page }) => {
    const loaded = page.waitForResponse((r) => r.url().endsWith('/__canvas/api/claude'));
    await page.goto('/__canvas/');
    await loaded;
    await openClaude(page);
    await expect(claude(page)).toContainText('Claude is switched off');
    await toggle(page).click();
    await expect(list(page)).toContainText('Nothing yet: sending an edit starts the log.');
    await expect(conversation(page)).toBeHidden();
    await toggle(page).click();
    await expect(conversation(page)).toBeVisible();
  });
});
