import fs from 'node:fs/promises';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, inspectorStarted, screen } from './helpers.ts';

// Stepping through a board: one screen at a time, the rest dimmed, in the order the outline lists them.

clearBoardBeforeEach();

// A run left going (Claude's, from a flow below) would keep the panel on its conversation in the flows after it.
test.afterEach(async ({ request }) => {
  await request.post('/__canvas/api/claude/stop', { data: {} });
  await request.post('/__canvas/api/claude/clear', { data: {} });
});

const FILE = 'fixtures/vite-react/.canvas/board.json';

const frame = (id: string, path: string, x: number, name: string, device = 'Mobile') => ({
  id,
  path,
  name,
  device,
  x,
  y: 200,
});
const THREE = [frame('f_one', '/', 0, 'Home'), frame('f_two', '/a', 500, 'Cart'), frame('f_three', '/b', 1000, 'Pay')];

async function openWith(page: Page, frames: object[] = THREE) {
  const headings = [{ id: 'h_one', text: 'Checkout', x: 0, y: 0 }];
  const data = { version: 2, frames, notes: [], connectors: [], headings };
  expect((await page.request.post('/__canvas/api/board/saved', { data })).ok()).toBe(true);
  await page.goto('/__canvas/');
  await expect(page.locator('.device')).toHaveCount(frames.length);
  for (let i = 0; i < frames.length; i++) await expect(screen(page, i).locator('body')).toBeVisible();
}

const dialog = (page: Page) => page.getByRole('dialog', { name: 'Step through' });
const bar = (page: Page) => dialog(page).locator('.step-bar');
const said = (page: Page) => dialog(page).getByRole('status');
const device = (page: Page, id: string) => page.locator(`[data-canvas-item="frame:${id}"]`);

async function boxOf(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} isn't on screen`);
  return box;
}

/** The box of a screen once the camera has stopped. */
async function settledBox(page: Page, id: string) {
  const selector = `[data-canvas-item="frame:${id}"]`;
  let last = '';
  await expect
    .poll(async () => {
      const now = JSON.stringify(await boxOf(page, selector));
      const same = now === last;
      last = now;
      return same;
    })
    .toBe(true);
  return boxOf(page, selector);
}

/** A screen is shown alone: centred in the stage beside the list, with the dimming's hole over it. */
async function isShown(page: Page, id: string) {
  const screenBox = await settledBox(page, id);
  const hole = await boxOf(page, '.step-hole');
  expect(Math.abs(hole.x - screenBox.x)).toBeLessThan(1);
  expect(Math.abs(hole.y - screenBox.y)).toBeLessThan(1);
  expect(Math.abs(hole.width - screenBox.width)).toBeLessThan(1);
  const stage = await boxOf(page, '.stage');
  expect(screenBox.x).toBeGreaterThanOrEqual(stage.x + 264 - 1);
  expect(screenBox.x + screenBox.width).toBeLessThanOrEqual(stage.x + stage.width);
}

test('P steps through the screens in order and Esc leaves the last one selected', async ({ page }) => {
  await openWith(page);
  await page.keyboard.press('p');
  await expect(dialog(page)).toBeFocused();
  await expect(dialog(page)).toHaveAttribute('aria-modal', 'true');
  await expect(page.locator('.app')).toHaveClass(/ui-hidden/);
  await expect(said(page)).toHaveText('Home, 1 of 3');
  await expect(bar(page)).toContainText('1 of 3');
  await expect(bar(page).getByRole('button', { name: 'Previous' })).toBeDisabled();
  await expect(dialog(page).getByRole('navigation').getByRole('heading', { name: 'Checkout' })).toBeVisible();
  await isShown(page, 'f_one');

  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('PageDown');
  await expect(bar(page)).toContainText('3 of 3');
  await expect(bar(page).getByRole('button', { name: 'Next' })).toBeDisabled();
  await isShown(page, 'f_three');
  await page.keyboard.press('Home');
  await expect(bar(page)).toContainText('1 of 3');
  await page.keyboard.press('End');
  await expect(bar(page)).toContainText('3 of 3');

  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.locator('.app')).not.toHaveClass(/ui-hidden/);
  await expect(device(page, 'f_three')).toHaveClass(/is-selected/);
});

test('starts at the selected screen, and picks one from the outline', async ({ page }) => {
  await openWith(page);
  await device(page, 'f_two').locator('.device-label').click();
  await page.keyboard.press('p');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
  const list = dialog(page).getByRole('navigation', { name: 'Screens' });
  await list.getByRole('button', { name: /Home/ }).click();
  await expect(said(page)).toHaveText('Home, 1 of 3');
  await expect(list.getByRole('button', { name: /Home/ })).toHaveAttribute('aria-current', 'step');
  await isShown(page, 'f_one');
  await page.keyboard.press('p');
  await expect(dialog(page)).toHaveCount(0);
});

test('the button opens it and gets the focus back, and the board’s keys do nothing behind it', async ({ page }) => {
  await openWith(page);
  const button = page.getByRole('button', { name: 'Step through', exact: true });
  await button.click();
  await expect(said(page)).toHaveText('Home, 1 of 3');
  // To the end by the button, which is then off: the keys are still heard.
  await bar(page).getByRole('button', { name: 'Next' }).click();
  await bar(page).getByRole('button', { name: 'Next' }).click();
  await expect(bar(page).getByRole('button', { name: 'Next' })).toBeDisabled();
  await page.keyboard.press('ArrowLeft');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('ControlOrMeta+d');
  await page.keyboard.press('n');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  for (let i = 0; i < 8; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('.step-through'))).toBe(true);
  await bar(page).getByRole('button', { name: 'Close' }).click();
  await expect(dialog(page)).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.locator('.device')).toHaveCount(3);
  await expect(page.locator('.note')).toHaveCount(0);
});

test('loads no page again', async ({ page }) => {
  await openWith(page);
  for (let i = 0; i < 3; i++) {
    await screen(page, i)
      .locator('body')
      .evaluate(() => Object.assign(window, { __kept: true }));
  }
  await page.keyboard.press('p');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Pay, 3 of 3');
  await isShown(page, 'f_three');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  for (let i = 0; i < 3; i++) {
    expect(
      await screen(page, i)
        .locator('body')
        .evaluate(() => (window as { __kept?: boolean }).__kept),
    ).toBe(true);
  }
});

test('scrolls a tall page to its end and no further', async ({ page }) => {
  await openWith(page, [frame('f_tall', '/tall.html', 0, 'Long')]);
  const height = () => device(page, 'f_tall').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect.poll(height).toBeGreaterThan(2000);
  await page.keyboard.press('p');
  await expect(said(page)).toHaveText('Long, 1 of 1');
  const top = await settledBox(page, 'f_tall');
  const stage = await boxOf(page, '.stage');
  expect(Math.abs(top.y - stage.y - 24)).toBeLessThan(1);

  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.mouse.wheel(300, 100_000);
  const end = await settledBox(page, 'f_tall');
  expect(Math.abs(end.y + end.height - (stage.y + stage.height - 80))).toBeLessThan(1);
  expect(Math.abs(end.x - top.x)).toBeLessThan(1);

  // Up by the arrows, and a window made smaller keeps how far down the page was.
  await page.keyboard.press('ArrowUp');
  const up = await settledBox(page, 'f_tall');
  expect(Math.abs(up.y - end.y - 80)).toBeLessThan(1);
  // How far down, in the page's own px: a lower window also shows the screen at another zoom.
  const down = async () => {
    const box = await settledBox(page, 'f_tall');
    return { by: ((stage.y + 24 - box.y) * 390) / box.width, width: box.width };
  };
  const before = await down();
  await page.setViewportSize({ width: 1400, height: 700 });
  await expect.poll(async () => (await down()).width).toBeLessThan(before.width - 20);
  expect(Math.abs((await down()).by - before.by)).toBeLessThan(2);

  // Closed and opened again, a tall page starts at its top.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await page.keyboard.press('p');
  await expect(said(page)).toHaveText('Long, 1 of 1');
  const room = await boxOf(page, '.stage');
  expect(Math.abs((await settledBox(page, 'f_tall')).y - room.y - 24)).toBeLessThan(1);
});

test('stays on the screen when something else moves the board', async ({ page }) => {
  await openWith(page);
  const claude = await connectClaude();
  await page.keyboard.press('p');
  await isShown(page, 'f_one');
  const before = await settledBox(page, 'f_one');
  const stage = await boxOf(page, '.stage');
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.keyboard.down('Meta');
  await page.mouse.wheel(0, -400);
  await page.keyboard.up('Meta');
  await claude.callTool({ name: 'add_screen', arguments: { page: '/a', device: 'Laptop' } });
  await expect(page.locator('.device')).toHaveCount(4);
  await expect(bar(page)).toContainText('of 4');
  const after = await settledBox(page, 'f_one');
  for (const side of ['x', 'y', 'width', 'height'] as const)
    expect(Math.abs(after[side] - before[side])).toBeLessThan(1);
  await claude.close();
});

test('a tall page keeps its place when a screen is added far off', async ({ page }) => {
  // Too far apart for the whole board to be fitted and read, so an added screen is brought into view by panning, at
  // the zoom the step already has: a window tall enough for a phone at 100%.
  await page.setViewportSize({ width: 1400, height: 1100 });
  await openWith(page, [frame('f_tall', '/tall.html', 0, 'Long'), frame('f_far', '/', 9000, 'Home')]);
  const height = () => device(page, 'f_tall').evaluate((el) => Number.parseFloat((el as HTMLElement).style.height));
  await expect.poll(height).toBeGreaterThan(2000);
  const claude = await connectClaude();
  await page.keyboard.press('p');
  await expect(said(page)).toHaveText('Long, 1 of 2');
  const top = await settledBox(page, 'f_tall');
  const stage = await boxOf(page, '.stage');
  await page.mouse.move(stage.x + stage.width / 2, stage.y + stage.height / 2);
  await page.mouse.wheel(0, 1200);
  const before = await settledBox(page, 'f_tall');
  expect(top.y - before.y).toBeGreaterThan(600);
  await claude.callTool({ name: 'add_screen', arguments: { page: '/a', device: 'Mobile' } });
  await expect(page.locator('.device')).toHaveCount(3);
  await expect(bar(page)).toContainText('of 3');
  const after = await settledBox(page, 'f_tall');
  for (const side of ['x', 'y', 'width', 'height'] as const)
    expect(Math.abs(after[side] - before[side])).toBeLessThan(1);
  await claude.close();
});

test('keeps the arrow keys when a page takes the focus', async ({ page }) => {
  await openWith(page);
  await page.keyboard.press('p');
  await expect(dialog(page)).toBeFocused();
  await screen(page, 0)
    .locator('body')
    .evaluate((body) => {
      const input = document.createElement('input');
      body.append(input);
    });
  await screen(page, 0).locator('input').focus();
  await expect(dialog(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
});

test('goes to the next screen when the one shown leaves the board', async ({ page }) => {
  await openWith(page);
  const claude = await connectClaude();
  await page.keyboard.press('p');
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
  await claude.callTool({ name: 'remove_screen', arguments: { page: '/a' } });
  await expect(said(page)).toHaveText('Pay, 2 of 2');
  await isShown(page, 'f_three');
  await claude.callTool({ name: 'remove_screen', arguments: { page: '/b' } });
  await expect(said(page)).toHaveText('Home, 1 of 1');
  await isShown(page, 'f_one');
  await claude.close();
});

test('changes nothing that is saved', async ({ page }) => {
  await openWith(page);
  const undo = page.getByRole('button', { name: 'Undo', exact: true });
  const redo = page.getByRole('button', { name: 'Redo', exact: true });
  const state = async () => [await undo.isDisabled(), await redo.isDisabled(), await fs.readFile(FILE, 'utf8')];
  await page.waitForTimeout(1000);
  const before = await state();
  await page.keyboard.press('p');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await isShown(page, 'f_three');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await page.waitForTimeout(1000);
  expect(await state()).toEqual(before);
});

/** Tab on from where the focus is until `target` has it. */
async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  await expect(target).toBeFocused();
}

test('leaves the panel usable while Claude is waiting for a yes', async ({ page }) => {
  await openWith(page);
  await device(page, 'f_one').locator('.device-label').click();
  await page.locator('.device iframe').first().hover();
  await page.getByRole('button', { name: 'Ask Claude about this' }).click();
  await page.locator('.ask-bar').getByLabel('Ask Claude').fill('change the source');
  await page.locator('.ask-bar').getByRole('button', { name: 'Ask Claude' }).click();
  const card = page.locator('.claude-approval');
  await expect(card).toBeVisible();

  // Opened by the button, the dialog takes the focus and the keys, though it isn't modal.
  await page.getByRole('button', { name: 'Step through', exact: true }).click();
  await expect(said(page)).toHaveText('Home, 1 of 3');
  await expect(dialog(page)).toHaveAttribute('aria-modal', 'false');
  await expect(dialog(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);

  // And from a key pressed in a screen's page.
  await inspectorStarted(page, 1);
  await screen(page, 1).locator('.card-header').click();
  await expect(device(page, 'f_two')).toHaveClass(/is-active/);
  await screen(page, 1).locator('.card-header').press('p');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
  await expect(dialog(page)).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Pay, 3 of 3');

  // Not modal, so Tab goes on out to what is waiting for an answer.
  await expect(card).toBeVisible();
  await tabTo(page, card.getByRole('button', { name: "Don't allow" }));
  await page.keyboard.press('Enter');
  await expect(card).toHaveCount(0);
  // With nothing left to answer, the interface goes, and the keys are the dialog's again.
  await expect(dialog(page)).toHaveAttribute('aria-modal', 'true');
  await expect(dialog(page)).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
});

/** Whether the focus is on the board or its list, behind the step. */
const onTheBoard = (page: Page) => page.evaluate(() => !!document.activeElement?.closest('main.stage, .panel'));

test('with Claude waiting, the board is out of reach and the step’s keys work from the panel', async ({ page }) => {
  await openWith(page);
  await device(page, 'f_one').locator('.device-label').click();
  await page.locator('.device iframe').first().hover();
  await page.getByRole('button', { name: 'Ask Claude about this' }).click();
  await page.locator('.ask-bar').getByLabel('Ask Claude').fill('change the source');
  await page.locator('.ask-bar').getByRole('button', { name: 'Ask Claude' }).click();
  const card = page.locator('.claude-approval');
  await expect(card).toBeVisible();
  await page.keyboard.press('o');
  await expect(page.getByRole('searchbox', { name: 'Filter the outline' })).toBeVisible();

  await page.getByRole('button', { name: 'Step through', exact: true }).click();
  await expect(dialog(page)).toBeFocused();
  await expect(page.locator('main.stage')).toHaveAttribute('inert');
  await expect(page.locator('aside.panel')).toHaveCount(0);
  for (const key of ['Shift+Tab', 'Tab']) {
    await dialog(page).focus();
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press(key);
      expect(await onTheBoard(page), `${key} ${i + 1}`).toBe(false);
    }
  }

  // From the card, which is beside the dialog: the arrows step, and Esc and P end it, the question still unanswered.
  const refuse = card.getByRole('button', { name: "Don't allow" });
  await dialog(page).focus();
  await tabTo(page, refuse);
  await page.keyboard.press('ArrowRight');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
  await page.keyboard.press('ArrowLeft');
  await expect(said(page)).toHaveText('Home, 1 of 3');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toHaveCount(0);
  await expect(card).toBeVisible();
  await expect(page.locator('main.stage')).not.toHaveAttribute('inert');

  await page.getByRole('button', { name: 'Step through', exact: true }).click();
  await refuse.focus();
  await page.keyboard.press('p');
  await expect(dialog(page)).toHaveCount(0);

  // Typing there is typing.
  await page.getByRole('button', { name: 'Step through', exact: true }).click();
  const field = page.locator('.claude-panel textarea').first();
  await field.focus();
  await page.keyboard.press('p');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  await expect(said(page)).toHaveText('Home, 1 of 3');
});

/** What a page's own script can post to the board, with no key behind it. */
const forged = (page: Page, i: number) =>
  screen(page, i)
    .locator('body')
    .evaluate(() => parent.postMessage({ channel: 'canvas', type: 'shortcut', action: 'step-through' }, '*'));

test('a page can’t start it by saying so, nor over an open document', async ({ page }) => {
  await openWith(page);
  await inspectorStarted(page, 1);
  await device(page, 'f_one').locator('.device-label').click();
  await forged(page, 1);
  await page.waitForTimeout(500);
  await expect(dialog(page)).toHaveCount(0);

  // With a screen focused, the same message is heard, but not with a document open over the board.
  await page.keyboard.press('Shift+N');
  const reader = page.locator('.doc-reader');
  await expect(reader).toBeVisible();
  await page.locator('.device iframe').nth(1).focus();
  await forged(page, 1);
  await page.waitForTimeout(500);
  await expect(dialog(page)).toHaveCount(0);
  await reader.getByRole('button', { name: 'Close' }).click();
  await expect(reader).toHaveCount(0);
  await page.locator('.device iframe').nth(1).focus();
  await forged(page, 1);
  await expect(dialog(page)).toBeVisible();
});

test('in a screen being used P is the page’s, and on the board it opens it', async ({ page }) => {
  await openWith(page);
  await inspectorStarted(page, 1);
  await page.keyboard.press('i');
  await screen(page, 1).locator('.card-header').click();
  await screen(page, 1).locator('.card-header').press('p');
  await page.waitForTimeout(500);
  await expect(dialog(page)).toHaveCount(0);
  // Nor can the page ask for it in words while it has the focus.
  await forged(page, 1);
  await page.waitForTimeout(500);
  await expect(dialog(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Zoom' }).first().focus();
  await page.keyboard.press('p');
  await expect(dialog(page)).toBeFocused();
});

test('a held P opens it or closes it once, while a held arrow goes on stepping', async ({ page }) => {
  await openWith(page);
  // A second `down` with no `up` between is a repeat, as a held key sends. One each: two would undo each other.
  await page.keyboard.down('p');
  await expect(dialog(page)).toBeFocused();
  await page.keyboard.down('p');
  await page.keyboard.up('p');
  await expect(said(page)).toHaveText('Home, 1 of 3');

  await page.keyboard.down('ArrowRight');
  await page.keyboard.down('ArrowRight');
  await page.keyboard.up('ArrowRight');
  await expect(said(page)).toHaveText('Pay, 3 of 3');

  await page.keyboard.down('p');
  await expect(dialog(page)).toHaveCount(0);
  await page.keyboard.down('p');
  await page.keyboard.up('p');
  await expect(dialog(page)).toHaveCount(0);
});

test('P pressed in a screen opens it, at that screen', async ({ page }) => {
  await openWith(page);
  await inspectorStarted(page, 1);
  await screen(page, 1).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await screen(page, 1).locator('.card-header').press('p');
  await expect(said(page)).toHaveText('Cart, 2 of 3');
  await expect(dialog(page)).toBeFocused();
});
