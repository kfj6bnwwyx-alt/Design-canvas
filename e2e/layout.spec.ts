import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, open, screen } from './helpers.ts';

// Claude's panel on the left and the right panel: what shows, and what opens them. `claude` is
// fixtures/fake-claude.mjs here (see playwright.config.ts).
clearBoardBeforeEach();
test.use({ viewport: { width: 1440, height: 900 } });

const clear = async ({ request }: { request: Page['request'] }) => {
  await request.post('/__canvas/api/claude/stop', { data: {} });
  await request.post('/__canvas/api/claude/clear', { data: {} });
};
test.beforeEach(clear);
test.afterEach(async ({ request }) => {
  await clear({ request });
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
});

const claude = (page: Page) => page.getByRole('complementary', { name: 'Claude' });
const right = (page: Page) => page.locator('aside.panel');
const claudeButton = (page: Page) => page.locator('.panel-open.is-claude');
const message = (page: Page) => page.getByLabel('Message Claude');
const boardWidth = (page: Page) => page.locator('.stage-wrap').evaluate((el) => el.getBoundingClientRect().width);
const run = (page: Page, prompt: string) =>
  page.request.post('/__canvas/api/claude/ask', { data: { prompt, mode: 'change' } });
const close = (page: Page) => claude(page).getByRole('button', { name: 'Close' }).click();

test('both panels show at first, and Claude stays closed once closed', async ({ page }) => {
  await open(page);
  await expect(claude(page)).toBeVisible();
  await expect(right(page)).toBeVisible();
  expect(await boardWidth(page)).toBe(880);

  await close(page);
  await expect(claude(page)).toBeHidden();
  await expect(claudeButton(page)).toBeFocused();
  expect(await boardWidth(page)).toBe(1200);

  await page.reload();
  await expect(claudeButton(page)).toBeVisible();
  await expect(claude(page)).toBeHidden();
  await expect(right(page)).toBeVisible();
});

test('the right panel closes and opens, and Claude is left as it was', async ({ page }) => {
  await open(page);
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await expect(right(page)).toBeHidden();
  await expect(claude(page)).toBeVisible();
  expect(await boardWidth(page)).toBe(1120);
  await page.locator('.panel-open.is-right').click();
  await expect(right(page)).toBeVisible();
  await expect(right(page).getByRole('tab', { name: 'Controls' })).toBeFocused();
});

test('selecting an element while a run is going shows the controls and leaves the conversation', async ({ page }) => {
  await open(page);
  await right(page).getByRole('tab', { name: 'Comments' }).click();
  await message(page).fill('wait forever');
  await message(page).press('Enter');
  await expect(page.locator('.claude-text')).toHaveText('Waiting.');

  await screen(page, 0).locator('.card-header').click();
  await expect(right(page).getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await expect(page.locator('.claude-text')).toBeVisible();
});

test('a run that needs a yes opens the closed panel', async ({ page }) => {
  await open(page);
  await close(page);
  await run(page, 'change the source');
  await expect(claude(page).locator('.claude-approval')).toBeVisible();
});

test('a run that needs a yes opens it in a narrow window showing the right panel, and unsaved', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await open(page);
  await expect(claude(page)).toBeHidden();
  await run(page, 'change the source');
  await expect(claude(page).locator('.claude-approval')).toBeVisible();
  await expect(right(page)).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('canvas:panels'))).toBeNull();
});

test('a run that needs a yes brings only Claude over a hidden interface', async ({ page }) => {
  await open(page);
  await close(page);
  await page.keyboard.press('ControlOrMeta+Backslash');
  await expect(right(page)).toHaveCount(0);
  await run(page, 'change the source');
  await expect(claude(page).locator('.claude-approval')).toBeVisible();
  await expect(right(page)).toHaveCount(0);
  await claude(page).getByRole('button', { name: "Don't allow" }).click();
  await expect(claude(page)).toBeHidden();
});

test('a half-typed message is there after closing and opening, and after a narrow window', async ({ page }) => {
  await open(page);
  await message(page).fill('half a thought');
  await close(page);
  await claudeButton(page).click();
  await expect(message(page)).toBeFocused();
  await expect(message(page)).toHaveValue('half a thought');

  await page.setViewportSize({ width: 1000, height: 700 });
  await expect(claude(page)).toBeVisible();
  await expect(right(page)).toBeHidden();
  await page.locator('.panel-open.is-right').click();
  await expect(claude(page)).toBeHidden();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(message(page)).toHaveValue('half a thought');
});

test('the place in the conversation is kept while the panel is closed', async ({ page }) => {
  await open(page);
  for (let i = 0; i < 3; i++) await run(page, `say ${i} ${'and more '.repeat(80)}`);
  const log = page.locator('.claude-log');
  await expect(page.locator('.claude-turn')).toHaveCount(3);
  await expect(page.locator('.claude-note')).toHaveCount(0);
  const top = () => log.evaluate((el) => el.scrollTop);
  await log.evaluate((el) => (el.scrollTop = 40));
  await close(page);
  await claudeButton(page).click();
  expect(await top()).toBe(40);
});

test('an edit is sent from above the message box, and from the edits with the panel closed', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  const send = page.getByRole('button', { name: 'Send 1 edit to Claude' });
  await expect(claude(page).getByRole('button', { name: '1 edit ready' })).toBeVisible();
  await expect(send).toHaveCount(1);
  await expect(claude(page).getByRole('button', { name: 'Send 1 edit to Claude' })).toBeVisible();

  await right(page).getByRole('tab', { name: 'Comments' }).click();
  await claude(page).getByRole('button', { name: '1 edit ready' }).click();
  await expect(right(page).getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');

  await close(page);
  await expect(send).toHaveCount(1);
  await expect(right(page).locator('.edits-foot').getByRole('button', { name: 'Send 1 edit to Claude' })).toBeVisible();
  await claudeButton(page).click();
  await claude(page).getByRole('button', { name: 'Send 1 edit to Claude' }).click();
  await expect(page.locator('.edit-state')).not.toHaveText('Not sent');
  await expect(page.getByRole('button', { name: '1 edit ready' })).toHaveCount(0);
});

const screens = (page: Page) => page.locator('.device');

/** Two screens, one selected: the only screen on a board can't be deleted. */
async function twoScreens(page: Page) {
  await open(page);
  await page.locator('.device-label').first().click();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(screens(page)).toHaveCount(2);
}
const inspect = (page: Page) => page.getByRole('radio', { name: /^Inspect/ });

/** What a key meant for a field would do on the board, had the focus been dropped there. */
async function typeOn(page: Page) {
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await page.keyboard.press('h');
}

async function boardUntouched(page: Page) {
  await expect(inspect(page)).toBeChecked();
  await expect(screens(page)).toHaveCount(2);
}

test('a yes that takes a field away from someone typing keeps their keys from the board', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await twoScreens(page);
  const field = right(page).getByRole('textbox').first();
  await field.click();
  await field.pressSequentially('ab');
  await run(page, 'change the source');
  await expect(right(page)).toBeHidden();
  await expect(claude(page)).toBeFocused();
  await typeOn(page);
  await boardUntouched(page);
  // Esc lets go, and the board has its keys again.
  await page.keyboard.press('Escape');
  await page.keyboard.press('h');
  await expect(inspect(page)).not.toBeChecked();
});

test('1 edit ready in a narrow window moves the focus to the panel it shows', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await twoScreens(page);
  await bumpHeaderFont(page);
  await page.locator('.device-label').first().click();
  await claudeButton(page).click();
  await claude(page).getByRole('button', { name: '1 edit ready' }).click();
  await expect(claude(page)).toBeHidden();
  await expect(right(page)).toBeFocused();
  await typeOn(page);
  await boardUntouched(page);
});

test('⌫ on the button that opens a panel just closed deletes nothing', async ({ page }) => {
  await twoScreens(page);
  await close(page);
  await expect(claudeButton(page)).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await expect(page.locator('.panel-open.is-right')).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await expect(screens(page)).toHaveCount(2);
});

test('a press back on the board gives it its keys again', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await twoScreens(page);
  await bumpHeaderFont(page);
  const press = [
    () => page.locator('.device-label').first().click(),
    () => page.locator('.stage').click({ position: { x: 20, y: 600 } }),
  ];
  for (const back of press) {
    await claudeButton(page).click();
    await claude(page).getByRole('button', { name: '1 edit ready' }).click();
    await expect(right(page)).toBeFocused();
    await back();
    await page.keyboard.press('h');
    await expect(inspect(page)).not.toBeChecked();
    await page.keyboard.press('v');
  }
  await page.locator('.device-label').first().click();
  await page.keyboard.press('Backspace');
  await expect(screens(page)).toHaveCount(1);
});

test('a resting panel leaves the ⌘ shortcuts to the board', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 700 });
  await twoScreens(page);
  await right(page).getByRole('textbox').first().click();
  await run(page, 'change the source');
  await expect(claude(page)).toBeFocused();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(screens(page)).toHaveCount(3);
});

test('⌫ straight after a button that goes when pressed deletes nothing', async ({ page }) => {
  await twoScreens(page);
  await bumpHeaderFont(page);
  await page.locator('.device-label').first().click();
  await claude(page).getByRole('button', { name: 'Send 1 edit to Claude' }).click();
  await expect(claude(page).getByRole('button', { name: '1 edit ready' })).toHaveCount(0);
  await expect(claude(page)).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(screens(page)).toHaveCount(2);
  // Nobody was typing: the tool keys are the board's still.
  await page.keyboard.press('h');
  await expect(inspect(page)).not.toBeChecked();
  await page.keyboard.press('v');

  await clear(page);
  await run(page, 'change the source');
  await claude(page).getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(claude(page).locator('.claude-approval')).toHaveCount(0);
  await expect(claude(page)).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(screens(page)).toHaveCount(2);
});

test('⌫ straight after a yes over a hidden interface deletes nothing', async ({ page }) => {
  await twoScreens(page);
  await page.keyboard.press('ControlOrMeta+Backslash');
  await run(page, 'change the source');
  await claude(page).getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(claude(page)).toBeHidden();
  await page.keyboard.press('Backspace');
  await expect(screens(page)).toHaveCount(2);
  await page.keyboard.press('ControlOrMeta+Backslash');
  await expect(right(page)).toBeVisible();
});

test('⇧C copies the name with the panel on Comments, or closed after that', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.locator('.device-label').first().click();
  for (const closed of [false, true]) {
    await right(page).getByRole('tab', { name: 'Comments' }).click();
    if (closed) await right(page).getByRole('button', { name: 'Hide panel' }).click();
    await page.evaluate(() => navigator.clipboard.writeText(''));
    await page.keyboard.press('Shift+C');
    await expect(page.locator('.copy-name')).toContainText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/ · \/ · Laptop$/);
  }
});

test('a line’s label is ready to type with the panel on Comments', async ({ page }) => {
  const note = (id: string, x: number) => ({ id, x, y: 0, runs: [{ text: id }] });
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      // A board with no screen reads as none.
      frames: [{ id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 700 }],
      notes: [note('n_one', 0), note('n_two', 500)],
      connectors: [{ id: 'c_one', from: { item: 'n_one' }, to: { item: 'n_two' } }],
    },
  });
  await page.goto('/__canvas/');
  await right(page).getByRole('tab', { name: 'Comments' }).click();
  await page.locator('.connector-hit').dblclick();
  await expect(page.getByLabel('Line label')).toBeFocused();
});

test('a log left at its end has caught up when the panel opens again', async ({ page }) => {
  await open(page);
  const say = (i: number) => run(page, `say ${i} ${'and more '.repeat(80)}`);
  for (let i = 0; i < 3; i++) await say(i);
  const log = page.locator('.claude-log');
  // How far the last line is under the bottom of the log.
  const below = () =>
    log.evaluate(
      (el) => (el.lastElementChild as Element).getBoundingClientRect().bottom - el.getBoundingClientRect().bottom,
    );
  await expect(page.locator('.claude-turn')).toHaveCount(3);
  await expect(page.locator('.claude-note')).toHaveCount(0);
  await expect.poll(below).toBeLessThan(2);
  await close(page);
  for (let i = 3; i < 5; i++) await say(i);
  await expect(page.locator('.claude-turn')).toHaveCount(5);
  await expect(page.locator('.claude-note')).toHaveCount(0);
  await claudeButton(page).click();
  await expect.poll(below).toBeLessThan(2);
});

test('with the interface hidden, what would change nothing on screen is off', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  await page.keyboard.press('ControlOrMeta+Backslash');
  await run(page, 'change the source');
  await expect(claude(page).locator('.claude-approval')).toBeVisible();
  await expect(claude(page).getByRole('button', { name: 'Close' })).toBeDisabled();
  await expect(claude(page).getByRole('button', { name: '1 edit ready' })).toBeDisabled();
});

test.describe('where Claude cannot run', () => {
  const W = Number(process.env.TEST_PARALLEL_INDEX ?? 0);
  const PORT = 4750 + 3 * W;
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${PORT}` });

  test.beforeAll(async () => {
    project = await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-e2e-layout-'));
    await fs.writeFile(path.join(project, 'package.json'), '{}');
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
    await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test("starts with Claude's panel closed", async ({ page }) => {
    const loaded = page.waitForResponse((r) => r.url().endsWith('/__canvas/api/claude'));
    await open(page);
    await loaded;
    await expect(claudeButton(page)).toBeVisible();
    await expect(claude(page)).toBeHidden();
    await claudeButton(page).click();
    await expect(claude(page)).toContainText('Claude is switched off');
  });
});
