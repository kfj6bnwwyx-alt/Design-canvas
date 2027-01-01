import fs from 'node:fs/promises';
import { addFromMenu, clearBoardBeforeEach, clearComments, open, openClaude, screen, showComments } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// A panel broken on purpose: the board, the screens' pages and what's typed to Claude stay as they were. Dates are what
// only one part draws here, so making them throw breaks that part and no other.
clearBoardBeforeEach();
test.afterEach(({ page }) => clearComments(page));
const DOCS = process.env.CANVAS_E2E_DOCS ?? 'fixtures/vite-react/.canvas/docs';
test.afterEach(() => fs.rm(DOCS, { recursive: true, force: true }));

type Breakable = 'toLocaleString' | 'toLocaleTimeString';

/** Make `method` throw in the canvas's page while `window.__broken` is set. */
const breakable = (page: Page, method: Breakable) =>
  page.addInitScript((name) => {
    if (window !== window.top) return;
    const real = Date.prototype[name];
    Date.prototype[name] = function (this: Date, ...args: []) {
      if ((window as { __broken?: boolean }).__broken) throw new Error('broken on purpose');
      return real.apply(this, args);
    };
  }, method);

const setBroken = (page: Page, broken: boolean) =>
  page.evaluate((value) => {
    (window as { __broken?: boolean }).__broken = value;
  }, broken);

const message = (page: Page) => page.getByLabel('Message Claude');
const crash = (page: Page, name: string) => page.getByRole('alert').filter({ hasText: `${name} stopped working.` });

/** Left in the first screen's page: gone if the page loads again. */
const markPage = (page: Page) =>
  screen(page, 0)
    .locator('body')
    .evaluate((el) => el.setAttribute('data-kept', 'yes'));

async function expectBoardAsItWas(page: Page) {
  await expect(screen(page, 0).locator('body')).toHaveAttribute('data-kept', 'yes');
  await expect(message(page)).toHaveValue('half a thought');
  await expect(page.getByRole('heading', { name: 'The canvas stopped drawing' })).toHaveCount(0);
}

test('the comments list failing leaves the board and what’s typed, and Try again draws it', async ({ page }) => {
  await breakable(page, 'toLocaleString');
  await open(page);
  await openClaude(page);
  await clearComments(page);
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'canvas', x: 40, y: 40 }, body: 'Roomier, please' },
  });
  await showComments(page);
  await expect(page.locator('.app > .panel').getByText('Roomier, please')).toBeVisible();
  await page.locator('.panel-tabs [data-tab="controls"]').click();
  await message(page).fill('half a thought');
  await markPage(page);

  await setBroken(page, true);
  await page.locator('.panel-tabs [data-tab="comments"]').click();
  await expect(crash(page, 'Comments')).toBeVisible();
  await expectBoardAsItWas(page);

  await setBroken(page, false);
  await crash(page, 'Comments').getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.app > .panel').getByText('Roomier, please')).toBeVisible();
  await expectBoardAsItWas(page);
});

test('Activity failing leaves Claude’s panel, the board and what’s typed', async ({ page }) => {
  await breakable(page, 'toLocaleTimeString');
  await open(page);
  await openClaude(page);
  // A comment is an event in the Activity list, which says when.
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'canvas', x: 40, y: 40 }, body: 'Roomier, please' },
  });
  await message(page).fill('half a thought');
  await markPage(page);

  await setBroken(page, true);
  await page.locator('.claude-side .activity-toggle').click();
  await expect(crash(page, 'Activity')).toBeVisible();
  await expectBoardAsItWas(page);

  await setBroken(page, false);
  await crash(page, 'Activity').getByRole('button', { name: 'Try again' }).click();
  await expect(crash(page, 'Activity')).toHaveCount(0);
  await expectBoardAsItWas(page);
});

/** Make drawing what matches `selector` throw, from now on; null for nothing. */
const breakDrawing = (page: Page, selector: string | null) =>
  page.evaluate((value) => {
    const win = window as { __breaks?: string | null; __breakable?: boolean };
    win.__breaks = value;
    if (win.__breakable) return;
    win.__breakable = true;
    const real = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (this: Element, ...args) {
      if (win.__breaks && this.matches(win.__breaks)) throw new Error('broken on purpose');
      return real.apply(this, args);
    };
  }, selector);

async function openTwoScreens(page: Page) {
  const frames = ['one', 'two'].map((n, i) => ({ id: `f_${n}`, path: '/', device: 'Mobile', x: i * 700, y: 0 }));
  const board = { version: 2, frames, notes: [], connectors: [] };
  await page.request.post('/__canvas/api/board/saved', { data: board });
  await page.goto('/__canvas/');
  for (const i of [0, 1]) await expect(screen(page, i).locator('canvas-inspector-overlay')).toBeAttached();
  for (const i of [0, 1])
    await screen(page, i)
      .locator('body')
      .evaluate((el) => el.setAttribute('data-kept', 'yes'));
}
const device = (page: Page, id: string) => page.locator(`[data-canvas-item="frame:${id}"]`);
const pageIn = (page: Page, id: string) => device(page, id).locator('> iframe').contentFrame().locator('body');

test('a screen’s name bar failing leaves its page running, and Try again draws it', async ({ page }) => {
  await openTwoScreens(page);
  await breakDrawing(page, '.device-name-input');
  await device(page, 'f_one').locator('.device-label').dblclick();
  await expect(device(page, 'f_one').getByRole('alert')).toContainText('The name bar stopped working.');
  for (const id of ['f_one', 'f_two']) await expect(pageIn(page, id)).toHaveAttribute('data-kept', 'yes');

  await breakDrawing(page, null);
  await device(page, 'f_one').getByRole('button', { name: 'Try again' }).click();
  await expect(device(page, 'f_one').locator('.device-label')).toBeVisible();
  for (const id of ['f_one', 'f_two']) await expect(pageIn(page, id)).toHaveAttribute('data-kept', 'yes');
});

test('a screen failing leaves the other screen’s page, comes back on Try again, and can be deleted as it is', async ({
  page,
}) => {
  await openTwoScreens(page);
  // A picked screen's page is where Tab goes, which is written on its frame: that is what fails, as its name is pressed.
  const fail = async () => {
    await page.keyboard.press('Escape');
    await breakDrawing(page, '[data-canvas-item="frame:f_one"] > iframe');
    await device(page, 'f_one').locator('.device-label').click();
    await expect(device(page, 'f_one').getByRole('alert')).toContainText('Screen stopped working.');
    await breakDrawing(page, null);
  };
  const before = await device(page, 'f_one').boundingBox();
  await fail();
  const after = await device(page, 'f_one').boundingBox();
  expect(after?.width).toBeCloseTo(before?.width ?? 0, 0);
  expect(after?.height).toBeCloseTo(before?.height ?? 0, 0);
  await expect(pageIn(page, 'f_two')).toHaveAttribute('data-kept', 'yes');

  await device(page, 'f_one').getByRole('button', { name: 'Try again' }).click();
  await expect(pageIn(page, 'f_one').locator('.card-header')).toBeVisible();

  await fail();
  const box = await device(page, 'f_one').boundingBox();
  if (!box) throw new Error('the screen is not on the board');
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.click(middle.x, middle.y);
  await expect(device(page, 'f_one')).toHaveClass(/is-selected/);
  await page.mouse.click(middle.x, middle.y, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(device(page, 'f_one')).toHaveCount(0);
  await expect(pageIn(page, 'f_two')).toHaveAttribute('data-kept', 'yes');
});

test('an open document failing keeps what was typed and not saved, after Try again and after closing it', async ({
  page,
}) => {
  await open(page);
  await addFromMenu(page, 'Doc');
  const reader = page.getByRole('dialog', { name: 'Brief' });
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeFocused();
  await page.keyboard.type('Brief');
  await page.keyboard.press('Enter');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved');
  const text = reader.getByRole('textbox', { name: 'Text, in Markdown' });
  await reader.getByRole('button', { name: 'Source' }).click();

  // The server takes no more of it, so what's typed from here on is in this tab only.
  let refuse = true;
  await page.route('**/__canvas/api/docs/**', (route) =>
    refuse && route.request().method() === 'PUT' ? route.abort() : route.continue(),
  );
  await text.fill('Only here');
  await expect(reader.locator('.doc-reader-state')).toHaveText('Couldn’t save: still trying');

  // Going to Read puts focus on the document: that is what fails.
  await page.evaluate(() => {
    const real = HTMLElement.prototype.focus;
    (window as { __broken?: boolean }).__broken = true;
    HTMLElement.prototype.focus = function (this: HTMLElement, ...args) {
      if ((window as { __broken?: boolean }).__broken && this.matches('.doc-reader')) throw new Error('on purpose');
      return real.apply(this, args);
    };
  });
  await reader.getByRole('button', { name: 'Read', exact: true }).click();
  await expect(crash(page, 'The document')).toBeVisible();
  await setBroken(page, false);
  await crash(page, 'The document').getByRole('button', { name: 'Try again' }).click();
  await expect(reader.locator('.md')).toHaveText('Only here');
  await expect(reader.locator('.doc-reader-state')).not.toHaveText('Saved');

  await page.keyboard.press('Escape');
  await expect(reader).toHaveCount(0);
  await page.locator('.doc-card').dblclick();
  await expect(reader).toContainText('Only here');
  await expect(reader.locator('.doc-reader-state')).not.toHaveText('Saved');

  refuse = false;
  await expect(reader.locator('.doc-reader-state')).toHaveText('Saved', { timeout: 20_000 });
  const files = await fs.readdir(DOCS);
  const saved = await Promise.all(files.map((f) => fs.readFile(`${DOCS}/${f}`, 'utf8')));
  expect(saved.join('')).toContain('Only here');
});
