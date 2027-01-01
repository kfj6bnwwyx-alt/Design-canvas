import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  bumpHeaderFont,
  clearBoardBeforeEach,
  clearComments,
  open,
  screen,
  showComments,
  takeBackEdits,
  view,
} from './helpers.ts';
import { expect, type Page, test } from './test.ts';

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
  await takeBackEdits(request);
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
  await showComments(page);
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

  await showComments(page);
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
    await showComments(page);
    if (closed) await right(page).getByRole('button', { name: 'Hide panel' }).click();
    await page.evaluate(() => navigator.clipboard.writeText(''));
    await page.keyboard.press('Shift+C');
    await expect(page.locator('.copy-name')).toContainText('Copied');
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/ · \/ · Laptop$/);
  }
});

test('a line’s label is ready to type with the panel on Layers, or closed', async ({ page }) => {
  const note = (id: string, x: number) => ({ id, x, y: 0, runs: [{ text: id }] });
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      // A board with no screen reads as none.
      frames: [{ id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 700 }],
      notes: [note('n_one', 0), { ...note('n_two', 500), y: 120 }],
      connectors: [{ id: 'c_one', from: { item: 'n_one' }, to: { item: 'n_two' } }],
    },
  });
  await page.goto('/__canvas/');
  // The first click of the two turns any other view to Controls; these two it leaves, so the double-click turns them.
  await tab(page, 'Layers').click();
  await page.locator('.connector-hit').dblclick();
  await expect(page.getByLabel('Line label')).toBeFocused();
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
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

/** A screen's box on the window. */
async function placeOf(page: Page) {
  const box = await page.locator('.device').first().boundingBox();
  if (!box) throw new Error('no screen');
  return box;
}

/** How far a screen is from where `was` says, on the window. */
const off = async (page: Page, was: { x: number; y: number }) => {
  const now = await placeOf(page);
  return Math.max(Math.abs(now.x - was.x), Math.abs(now.y - was.y));
};

test('the first look is the whole board, clear of the panel that opens a moment later', async ({ page }) => {
  // The server's word on whether Claude can run, held until the board is drawn: the panel then opens over a fitted one.
  let answer = () => {};
  const drawn = new Promise<void>((resolve) => {
    answer = resolve;
  });
  // It comes by the request and by the event stream alike.
  await page.route(/\/__canvas\/api\/(claude|events)(\?.*)?$/, async (route) => {
    await drawn;
    await route.continue();
  });
  await open(page);
  await expect(claude(page)).toBeHidden();
  answer();
  await expect(claude(page)).toBeVisible();
  // Fitted to the stage as it ends up: the screen is whole on it, and in its middle.
  const fitted = async () => {
    const stage = await page.locator('.stage').boundingBox();
    const box = await placeOf(page);
    if (!stage) return false;
    const whole = box.x >= stage.x && box.x + box.width <= stage.x + stage.width;
    return whole && Math.abs(box.x + box.width / 2 - stage.x - stage.width / 2) < 1;
  };
  await expect.poll(fitted).toBe(true);
});

test('the board stays where it is on the window as Claude’s panel goes and comes', async ({ page }) => {
  await open(page);
  await expect(claude(page)).toBeVisible();
  const was = await placeOf(page);
  await close(page);
  expect(await off(page, was)).toBeLessThan(1);
  await claudeButton(page).click();
  await expect(claude(page)).toBeVisible();
  expect(await off(page, was)).toBeLessThan(1);

  // Widened by its grabber, the board follows the edge; closed after that, it stays where it then is.
  await claude(page).getByRole('separator').press('Shift+ArrowRight');
  await expect.poll(async () => (await placeOf(page)).x).toBeGreaterThan(was.x + 1);
  const wider = await placeOf(page);
  await close(page);
  expect(await off(page, wider)).toBeLessThan(1);

  // A window too narrow for both shows one at a time: Claude's gives way to the right one.
  await claudeButton(page).click();
  const open1440 = await placeOf(page);
  await page.setViewportSize({ width: 1000, height: 900 });
  await expect(right(page)).toBeHidden();
  await page.locator('.panel-open.is-right').click();
  await expect(claude(page)).toBeHidden();
  expect(await off(page, open1440)).toBeLessThan(1);
});

test('a screen the panel would cover slides into view as it opens', async ({ page }) => {
  await open(page);
  await expect(claude(page)).toBeVisible();
  await close(page);
  const was = await placeOf(page);
  // Panned to 100 px from the window's left edge, under where the panel stands.
  await page.locator('.stage').dispatchEvent('wheel', { deltaX: was.x - 100, deltaY: 0 });
  await expect.poll(async () => Math.round((await placeOf(page)).x)).toBe(100);
  await claudeButton(page).click();
  await expect.poll(async () => Math.round((await placeOf(page)).x)).toBe(320);
});

test('a screen wider than the board slides until its left edge shows', async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await open(page);
  await expect(claude(page)).toBeHidden();
  await claudeButton(page).click();
  await expect.poll(async () => Math.round((await placeOf(page)).x)).toBe(320);
});

/** Holds the first screen by its name while a run's approval opens Claude's closed panel. */
async function heldAsClaudeAsks(page: Page, moved: number) {
  // The screen is what's measured: its name's own box settles by a fraction of a pixel as the page loads.
  const at = () => placeOf(page);
  const was = await at();
  const name = await page.locator('.device-label').first().boundingBox();
  if (!name) throw new Error('nothing to hold');
  const hold = { x: name.x + 30, y: name.y + name.height / 2 };
  await page.mouse.move(hold.x, hold.y);
  await page.mouse.down();
  if (moved) await page.mouse.move(hold.x + moved, hold.y, { steps: 4 });
  await run(page, 'change the source');
  await expect(claude(page).locator('.claude-approval')).toBeVisible();
  // Still where the pointer has it, and there it lands. A move with the button down follows the panel.
  await expect.poll(async () => Math.round((await at()).x - was.x)).toBe(moved);
  await page.mouse.move(hold.x + moved + (moved ? 10 : 0), hold.y);
  await expect.poll(async () => Math.round((await at()).x - was.x)).toBe(moved ? moved + 10 : 0);
  await page.mouse.up();
  await expect.poll(async () => Math.round((await at()).x - was.x)).toBe(moved ? moved + 10 : 0);
  await expect.poll(async () => Math.round((await at()).y - was.y)).toBe(0);
}

for (const [how, moved] of [
  ['mid-drag', 60],
  ['pressed and not moved', 0],
] as const) {
  test(`a screen held ${how} as Claude’s panel opens stays under the pointer`, async ({ page }) => {
    await open(page);
    await expect(claude(page)).toBeVisible();
    await close(page);
    await heldAsClaudeAsks(page, moved);
  });
}

test('a line being drawn as Claude’s panel opens ends where it is let go', async ({ page }) => {
  await open(page);
  await expect(claude(page)).toBeVisible();
  await close(page);
  await page.keyboard.press('l');
  // Open board under the screen.
  const box = await placeOf(page);
  const from = { x: box.x + 40, y: box.y + box.height + 40 };
  const to = { x: box.x + 340, y: from.y + 40 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await run(page, 'change the source');
  await expect(claude(page).locator('.claude-approval')).toBeVisible();
  await page.mouse.move(to.x, to.y, { steps: 4 });
  await page.mouse.up();
  const line = page.locator('.connector-hit');
  await expect(line).toHaveCount(1);
  const ends = await line.evaluate((el: SVGPathElement) => {
    const at = (l: number) => el.getPointAtLength(l).matrixTransform(el.getScreenCTM() as DOMMatrix);
    return [at(0), at(el.getTotalLength())].map((p) => ({ x: p.x, y: p.y }));
  });
  for (const [end, want] of [
    [ends[0], from],
    [ends[1], to],
  ] as const) {
    expect(Math.abs(end.x - want.x)).toBeLessThan(2);
    expect(Math.abs(end.y - want.y)).toBeLessThan(2);
  }
});

/** Waits for the camera to stop, and says where it did. */
async function cameraStill(page: Page) {
  let last = '';
  const still = async () => {
    const now = await view(page);
    const same = now === last;
    last = now;
    return same;
  };
  await expect.poll(still, { intervals: [200] }).toBe(true);
  return last;
}

test('closing step through brings the screen into view where the panels cut it', async ({ page }) => {
  await open(page);
  await expect(claude(page)).toBeVisible();
  await page.keyboard.press('p');
  await expect(claude(page)).toBeHidden();
  await cameraStill(page);
  const stepped = await placeOf(page);
  await page.keyboard.press('Escape');
  await expect(claude(page)).toBeVisible();
  await expect(right(page)).toBeVisible();
  // The laptop is wider than the board between the panels, so its left edge shows; it goes neither up nor down.
  await expect.poll(async () => Math.round((await placeOf(page)).x)).toBe(320);
  expect(Math.abs((await placeOf(page)).y - stepped.y)).toBeLessThan(1);
});

test('closing step through moves nothing where the screen is whole', async ({ page }) => {
  await open(page);
  await close(page);
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await page.keyboard.press('p');
  const stepped = await cameraStill(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.panel-open.is-right')).toBeVisible();
  expect(await cameraStill(page)).toBe(stepped);
});

const tab = (page: Page, name: string) => right(page).getByRole('tab', { name, exact: true });
const selectedTab = (page: Page, name: string) => expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
const commentsButton = (page: Page) => page.getByRole('button', { name: /^Comments(, \d+ open)?$/ });
const filter = (page: Page) => page.getByRole('searchbox', { name: 'Filter the board' });
const threads = (page: Page) => page.getByRole('region', { name: 'Comments' });
/** An element near the top of the first screen's page, picked with a click on it. */
const pickInPage = (page: Page) => screen(page, 0).locator('.card-header').click();
const picked = (page: Page) => right(page).locator('[role="treeitem"][aria-selected="true"]');

test('O shows Board with its filter focused, Esc goes back, and O goes to the list used last', async ({ page }) => {
  await open(page);
  await selectedTab(page, 'Controls');
  await page.keyboard.press('o');
  await selectedTab(page, 'Board');
  await expect(filter(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await selectedTab(page, 'Controls');
  await expect(tab(page, 'Controls')).toBeFocused();

  await tab(page, 'Layers').click();
  await tab(page, 'Controls').click();
  await page.keyboard.press('o');
  await selectedTab(page, 'Layers');
});

test('a click on a tab does not move the focus into a filter', async ({ page }) => {
  await open(page);
  await tab(page, 'Board').click();
  await expect(tab(page, 'Board')).toBeFocused();
  await expect(filter(page)).toBeVisible();
});

test('picking on a page leaves Layers and selects the row, and takes Board to the controls', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await tab(page, 'Layers').click();
  await expect(right(page).getByRole('treeitem').first()).toBeVisible();
  await pickInPage(page);
  await expect(picked(page)).toHaveCount(1);
  await selectedTab(page, 'Layers');

  await tab(page, 'Board').click();
  await screen(page, 0)
    .locator('body')
    .click({ position: { x: 5, y: 200 } });
  await selectedTab(page, 'Controls');
});

for (const name of ['Board', 'Layers']) {
  test(`⌫ after a click on a bare part of ${name} deletes nothing`, async ({ page }) => {
    await twoScreens(page);
    await tab(page, name).click();
    const close = await right(page).getByRole('button', { name: 'Hide panel' }).boundingBox();
    if (!close) throw new Error('no close button');
    // The head beside it, which holds nothing to press.
    await page.mouse.click(close.x - 4, close.y + close.height / 2);
    await typeOn(page);
    await expect(screens(page)).toHaveCount(2);
    await page.keyboard.press('Escape');
    await selectedTab(page, 'Controls');
    await page.keyboard.press('Backspace');
    await expect(screens(page)).toHaveCount(2);
  });
}

test('a press on the board takes the keys back from the Board list', async ({ page }) => {
  await open(page);
  await page.keyboard.press('o');
  await page.keyboard.press('ArrowDown');
  await expect(right(page).getByRole('listbox')).toBeFocused();
  await page.locator('.stage').click({ position: { x: 20, y: 600 } });
  await page.keyboard.press('h');
  await expect(inspect(page)).not.toBeChecked();
  await expect(filter(page)).toHaveValue('');
});

const commentsTab = (page: Page) => right(page).getByRole('tab', { name: /^Comments(, \d+ open)?$/ });
const commentTool = (page: Page) => page.getByRole('radio', { name: /^Comment/ });
const postComment = async (page: Page) => {
  const posted = await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'canvas', x: 40, y: 40 }, body: 'Too small' },
  });
  expect(await posted.text()).toContain('Too small');
};

test('Comments is a tab with the count of open threads, reached with the arrows', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await expect(commentsTab(page)).toHaveAccessibleName('Comments');
  await postComment(page);
  await expect(commentsTab(page)).toHaveAccessibleName('Comments, 1 open');
  await expect(commentsTab(page)).toContainText('1');
  await expect(commentsButton(page)).toHaveCount(0);

  await tab(page, 'Controls').click();
  await page.keyboard.press('ArrowRight');
  await selectedTab(page, 'Components');
  await page.keyboard.press('ArrowRight');
  await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');
  await expect(commentsTab(page)).toBeFocused();
  await expect(commentsTab(page)).toHaveClass('on');
  await expect(threads(page)).toBeVisible();
  await expect(right(page).getByRole('tabpanel', { name: 'Comments, 1 open' })).toBeVisible();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ArrowRight');
  await selectedTab(page, 'Board');
  await page.keyboard.press('ArrowLeft');
  await expect(commentsTab(page)).toBeFocused();
  await clearComments(page);
});

test('the threads follow the Comment tool, and leaving it goes back', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');

  // A comment left on a page brings them back from another tab.
  await tab(page, 'Controls').click();
  await pickInPage(page);
  await expect(page.getByRole('textbox', { name: 'Comment' })).toBeVisible();
  await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Escape');

  // So does the tool pressed again, by its button and by its key.
  await tab(page, 'Controls').click();
  await commentTool(page).click();
  await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');
  await tab(page, 'Controls').click();
  await page.keyboard.press('c');
  await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');

  await page.keyboard.press('v');
  await selectedTab(page, 'Controls');

  // Picked by hand, they stay.
  await commentsTab(page).click();
  await page.keyboard.press('c');
  await page.keyboard.press('v');
  await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');
});

test('closing and opening the panel on the threads still goes back as the tool is left', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await page.keyboard.press('c');
  for (const opener of [page.locator('.panel-open.is-right'), commentsButton(page)]) {
    await right(page).getByRole('button', { name: 'Hide panel' }).click();
    await opener.click();
    await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');
  }
  await page.keyboard.press('v');
  await selectedTab(page, 'Controls');

  // The lit tab pressed is the threads picked.
  await page.keyboard.press('c');
  await commentsTab(page).click();
  await page.keyboard.press('v');
  await page.keyboard.press('h');
  await expect(inspect(page)).not.toBeChecked();
  await expect(commentsTab(page)).toHaveAttribute('aria-selected', 'true');
});

test('a thread opened in the panel stays when the Comment tool is left', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await postComment(page);
  await page.keyboard.press('c');
  await threads(page)
    .getByRole('button', { name: /Too small/ })
    .click();
  const thread = page.getByRole('region', { name: 'Thread' });
  await expect(thread).toBeVisible();
  await page.keyboard.press('v');
  await expect(inspect(page)).toBeChecked();
  // A key after it, so what leaving the tool does has been done.
  await page.keyboard.press('h');
  await expect(inspect(page)).not.toBeChecked();
  await expect(thread).toBeVisible();
  // Closed by hand, and another tool pressed: the tool has had its turn, so the threads stay.
  await thread.getByRole('button', { name: /All comments/ }).click();
  await expect(threads(page)).toBeVisible();
  await page.keyboard.press('v');
  await expect(inspect(page)).toBeChecked();
  await page.keyboard.press('h');
  await expect(inspect(page)).not.toBeChecked();
  await expect(threads(page)).toBeVisible();
  await clearComments(page);
});

test('the button over the board shows only while the panel is closed, and opens it on the threads', async ({
  page,
}) => {
  await open(page);
  await clearComments(page);
  await postComment(page);
  await expect(commentsButton(page)).toHaveCount(0);
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await expect(commentsButton(page)).toHaveAccessibleName('Comments, 1 open');
  await expect(commentsButton(page)).toContainText('1');
  await commentsButton(page).click();
  await expect(threads(page)).toBeVisible();
  await expect(commentsTab(page)).toBeFocused();
  await expect(commentsButton(page)).toHaveCount(0);
  await clearComments(page);
});

test('the Comment tool opens a closed panel, and a comment left after closing it again does not', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await page.keyboard.press('c');
  await expect(threads(page)).toBeVisible();
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await pickInPage(page);
  await expect(page.getByRole('textbox', { name: 'Comment' })).toBeVisible();
  await expect(right(page)).toBeHidden();
});

test('the five tabs and the way to close fit the right panel as it opens and at its narrowest', async ({ page }) => {
  await open(page);
  await clearComments(page);
  for (let i = 0; i < 101; i++) await postComment(page);
  await expect(commentsTab(page)).toHaveAccessibleName('Comments, 101 open');
  await expect(commentsTab(page)).toHaveText('99+');
  const fits = async () => {
    const panel = await right(page).boundingBox();
    const hide = await right(page).getByRole('button', { name: 'Hide panel' }).boundingBox();
    const tabs = await right(page).getByRole('tab').all();
    if (!(panel && hide)) throw new Error('not drawn');
    let from = panel.x;
    for (const one of tabs) {
      const box = await one.boundingBox();
      if (!box) throw new Error('tab not drawn');
      // Inside the panel, clear of the tab before it, and clear of the way to close.
      expect(box.x).toBeGreaterThanOrEqual(from);
      expect(box.x + box.width).toBeLessThanOrEqual(hide.x);
      from = box.x + box.width;
    }
    expect(tabs).toHaveLength(5);
    expect(hide.x + hide.width).toBeLessThanOrEqual(panel.x + panel.width);
  };
  await fits();
  // Between the two ends, dragged a little narrower than it opens.
  const grabber = await page.getByRole('separator', { name: 'Resize the panel' }).boundingBox();
  if (!grabber) throw new Error('no grabber');
  const [x, y] = [grabber.x + grabber.width / 2, grabber.y + grabber.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 8, y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(async () => (await right(page).boundingBox())?.width).toBe(232);
  await fits();
  await page.getByRole('separator', { name: 'Resize the panel' }).press('Home');
  await expect.poll(async () => (await right(page).boundingBox())?.width).toBe(200);
  await fits();
  await clearComments(page);
});

// A system font wider than macOS's (DejaVu Sans, on many Linux desktops), stood in for by letters set further apart.
const widerFont = (px: number) => `.panel-tabs, .panel-tabs * { letter-spacing: ${px}px; }`;

test('with a wider system font the tabs give up room and the way to close stays whole', async ({ page }) => {
  await open(page);
  const bar = right(page).locator('.panel-tabs');
  const words = ['Board', 'Layers', 'Controls'];
  const tabsNow = () =>
    bar.evaluate((el) =>
      [...el.querySelectorAll('button')].map((b) => {
        const { x, width } = b.getBoundingClientRect();
        const label = b.querySelector('.tab-words');
        return { x, width, cut: !!label && label.scrollWidth > label.clientWidth };
      }),
    );
  const fits = async () => {
    const panel = await right(page).boundingBox();
    if (!panel) throw new Error('not drawn');
    const tabs = await tabsNow();
    for (let i = 1; i < tabs.length; i++) expect(tabs[i].x).toBeGreaterThanOrEqual(tabs[i - 1].x + tabs[i - 1].width);
    const hide = tabs[tabs.length - 1];
    expect(hide.x + hide.width).toBeLessThanOrEqual(panel.x + panel.width);
    return { tabs, hide };
  };
  const usual = await fits();
  expect(usual.tabs.filter((t) => t.cut)).toEqual([]);
  // With the usual font a tab has its room at both sides of its words: about 3.7px each at the width the panel opens with.
  const sides = await bar.evaluate((el) =>
    [...el.querySelectorAll('.tab-words')].map(
      (w) => (w.parentElement as Element).getBoundingClientRect().width - w.getBoundingClientRect().width,
    ),
  );
  for (const room of sides) expect(room).toBeCloseTo(7.4, 0);

  // A little wider, there is still room for the whole words once the space around them is given up.
  const little = await page.addStyleTag({ content: widerFont(1) });
  const narrowed = await fits();
  expect(narrowed.tabs.filter((t) => t.cut)).toEqual([]);
  expect(narrowed.hide.width).toBe(usual.hide.width);
  await little.evaluate((el) => (el as Element).remove());

  await page.addStyleTag({ content: widerFont(4) });
  for (const narrowest of [false, true]) {
    if (narrowest) await page.getByRole('separator', { name: 'Resize the panel' }).press('Home');
    const { tabs, hide } = await fits();
    expect(tabs.some((t) => t.cut)).toBe(true);
    expect(hide.width).toBeGreaterThanOrEqual(narrowest ? 20 : usual.hide.width);
    for (const name of words) {
      const tab = right(page).getByRole('tab', { name, exact: true });
      await expect(tab).toHaveAttribute('title', name);
      await expect(tab.locator('.tab-words')).toHaveCSS('text-overflow', 'ellipsis');
    }
  }
  const type = await right(page)
    .getByRole('tab', { name: 'Controls' })
    .evaluate((el) => getComputedStyle(el).fontSize);
  expect(Number.parseFloat(type)).toBeGreaterThanOrEqual(11);
});

test('with the panel closed, picking an element leaves it closed', async ({ page }) => {
  await open(page);
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await pickInPage(page);
  // The pick reached the board: the ask box's button shows by it.
  await expect(page.getByRole('button', { name: 'Ask Claude about this' })).toBeVisible();
  await expect(right(page)).toBeHidden();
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

test('after a tab, a hidden interface leaves the board its tools, and Space pans', async ({ page }) => {
  await twoScreens(page);
  await tab(page, 'Controls').click();
  await page.keyboard.press('ControlOrMeta+Backslash');
  await expect(right(page)).toHaveCount(0);
  await page.keyboard.down('Space');
  await expect(page.locator('.stage')).toHaveClass(/can-pan/);
  await page.keyboard.up('Space');
  await expect(page.locator('.stage')).not.toHaveClass(/can-pan/);
  await page.keyboard.press('Backspace');
  await expect(screens(page)).toHaveCount(2);
  await page.keyboard.press('h');
  await expect(page.locator('.stage')).toHaveClass(/can-pan/);
});

test('⌫ after a corner button goes deletes nothing', async ({ page }) => {
  await twoScreens(page);
  await close(page);
  await expect(claudeButton(page)).toBeFocused();
  await run(page, 'change the source');
  await expect(claude(page)).toBeFocused();
  await typeOn(page);
  await expect(screens(page)).toHaveCount(2);
  await clear(page);

  await page.keyboard.press('v');
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await expect(page.locator('.panel-open.is-right')).toBeFocused();
  await page.keyboard.press('c');
  await expect(right(page)).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await expect(screens(page)).toHaveCount(2);
});

test('C and ⇧C with the interface hidden open no panel and save no choice', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.locator('.device-label').first().click();
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  const saved = () => page.evaluate(() => localStorage.getItem('canvas:panels'));
  const was = await saved();
  await page.keyboard.press('ControlOrMeta+Backslash');
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.keyboard.press('Shift+C');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toMatch(/ · \/ · Laptop$/);
  await page.keyboard.press('c');
  expect(await saved()).toBe(was);
  await page.keyboard.press('ControlOrMeta+Backslash');
  await expect(page.locator('.panel-open.is-right')).toBeVisible();
  await expect(right(page)).toBeHidden();
  // The view did change: that's what the panel holds as it opens.
  await page.locator('.panel-open.is-right').click();
  await expect(threads(page)).toBeVisible();
});

test('the right panel is named', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('complementary', { name: 'Board, layers and controls' })).toBeVisible();
});

/** A screen, a note and a line between two notes. */
async function withNotes(page: Page) {
  const note = (id: string, x: number) => ({ id, x, y: 0, runs: [{ text: id }] });
  await page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 'f_one', path: '/', device: 'Mobile', x: 0, y: 300 }],
      notes: [note('n_one', 0), { ...note('n_two', 500), y: 120 }],
      connectors: [{ id: 'c_one', from: { item: 'n_one' }, to: { item: 'n_two' } }],
    },
  });
  await page.goto('/__canvas/');
}

/** A click halfway along the line: the middle of its box may be off it. */
async function clickLine(page: Page) {
  const at = await page.locator('.connector-hit').evaluate((el) => {
    const path = el as SVGPathElement;
    const m = path.getScreenCTM();
    if (!m) throw new Error('no matrix');
    const p = path.getPointAtLength(path.getTotalLength() / 2);
    return { x: p.x * m.a + m.e, y: p.y * m.d + m.f };
  });
  await page.mouse.click(at.x, at.y);
}

test('a click on a screen, a note or a line shows the controls, and a drag does not', async ({ page }) => {
  await withNotes(page);
  const items = [page.locator('.device-label').first(), page.locator('.note').first()];
  for (const click of [() => items[0].click(), () => items[1].click(), () => clickLine(page)]) {
    await tab(page, 'Board').click();
    await click();
    await selectedTab(page, 'Controls');
  }

  await tab(page, 'Board').click();
  for (const item of items) {
    const box = await item.boundingBox();
    if (!box) throw new Error('nothing to drag');
    const from = { x: box.x + 20, y: box.y + box.height / 2 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 30, from.y + 30, { steps: 4 });
    await page.mouse.up();
    await selectedTab(page, 'Board');
  }

  await tab(page, 'Layers').click();
  await items[0].click();
  await selectedTab(page, 'Layers');

  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await items[1].click();
  await expect(page.locator('.note.is-selected')).toHaveCount(1);
  await expect(right(page)).toBeHidden();
});

test('⌫ after stepping from a tab or a corner button deletes nothing', async ({ page }) => {
  await twoScreens(page);
  await page.locator('.device-label').first().click();
  await close(page);
  for (const from of [tab(page, 'Controls'), claudeButton(page)]) {
    await from.focus();
    await page.keyboard.press('p');
    await expect(right(page)).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(right(page)).toBeVisible();
    await expect(page.locator(':focus')).toHaveClass(/panel|claude/);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await expect(screens(page)).toHaveCount(2);
  }
});
