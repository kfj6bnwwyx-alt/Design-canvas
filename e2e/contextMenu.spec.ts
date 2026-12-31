import { clearBoardBeforeEach, dragTo, middle, open, screen, view } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

clearBoardBeforeEach();

const menu = (page: Page, name: string) => page.getByRole('menu', { name, exact: true });
const item = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
/** A screen's place on the board, in world px. */
const placeOf = (page: Page, i: number) =>
  page
    .locator('.device')
    .nth(i)
    .evaluate((el) => [
      Number.parseFloat((el as HTMLElement).style.left),
      Number.parseFloat((el as HTMLElement).style.top),
    ]);

test("right-clicking a screen's name opens its menu, and Duplicate copies it beside it", async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click({ button: 'right' });
  await expect(menu(page, 'Screen')).toBeVisible();
  // Its first row says what the rows below act on, and is no row to choose.
  await expect(menu(page, 'Screen').locator('.menu-heading')).toHaveText('Screen · Laptop /');
  await expect(menu(page, 'Screen').getByRole('menuitem').first()).toHaveText(/Duplicate/);
  // Right-clicking selected it, as the panel shows.
  await expect(page.locator('.device').first()).toHaveClass(/is-selected/);
  await item(page, 'Duplicate').click();
  await expect(menu(page, 'Screen')).toHaveCount(0);
  await expect(page.locator('.device')).toHaveCount(2);
  // The copy is selected, beside the original and clear of it.
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-selected/);
  const [[x0, y0], [x1, y1]] = [await placeOf(page, 0), await placeOf(page, 1)];
  expect(y1).toBe(y0);
  expect(x1).toBeGreaterThan(x0 + 1280);

  // ⌘D makes another, and undo takes it back (after a pause, which ends the step before).
  await page.waitForTimeout(500);
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.device')).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
});

test('right-clicking inside a page opens the screen’s menu there, but not while using the page', async ({ page }) => {
  await open(page);
  const header = screen(page, 0).locator('.card-header');
  await header.click({ button: 'right', position: { x: 10, y: 5 } });
  await expect(menu(page, 'Screen')).toBeVisible();
  const box = await header.boundingBox();
  const at = await menu(page, 'Screen').boundingBox();
  if (!box || !at) throw new Error('not on screen');
  expect(Math.abs(at.x - (box.x + 10 * (box.width / (await header.evaluate((el) => el.clientWidth)))))).toBeLessThan(4);
  // A page could have asked for it, so it takes no keys until the person clicks it; Esc still closes it.
  await expect(menu(page, 'Screen')).not.toBeFocused();
  await page.waitForTimeout(400);
  // Pointing at it doesn't give it the keys either: only a click does, and a click on a row chooses it.
  await item(page, 'Duplicate as variant').hover();
  await expect(item(page, 'Duplicate as variant')).not.toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu(page, 'Screen')).toHaveCount(0);

  // Esc, then a right-click again opens it (a menu from a page opens at most once a second).
  await page.waitForTimeout(1000);
  await header.click({ button: 'right', position: { x: 10, y: 5 } });
  await expect(menu(page, 'Screen')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu(page, 'Screen')).toHaveCount(0);

  // And straight after a click in the toolbar.
  await page.waitForTimeout(1000);
  await page.getByRole('radio', { name: 'Inspect' }).click();
  await header.click({ button: 'right', position: { x: 10, y: 5 } });
  await expect(menu(page, 'Screen')).toBeVisible();
  await page.keyboard.press('Escape');

  // And after zooming with the wheel over the page, the pointer still on it.
  await page.waitForTimeout(1000);
  const spot = await header.boundingBox();
  if (!spot) throw new Error('no header');
  await page.mouse.move(spot.x + 10, spot.y + 5);
  await page.keyboard.down('ControlOrMeta');
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('ControlOrMeta');
  await page.waitForTimeout(300);
  await header.click({ button: 'right', position: { x: 10, y: 5 } });
  await expect(menu(page, 'Screen')).toBeVisible();
  await page.keyboard.press('Escape');

  // Interact gives the page its own right-click.
  await page.keyboard.press('i');
  await header.click({ button: 'right' });
  await page.waitForTimeout(300);
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('a menu a page opened closes when a board key is used, from the page or the board', async ({ page }) => {
  await open(page);
  const header = screen(page, 0).locator('.card-header');
  await header.click({ button: 'right', position: { x: 10, y: 5 } });
  await expect(menu(page, 'Screen')).toBeVisible();
  // Focus is still in the page, so this is the screen's forwarded key.
  await page.keyboard.press('h');
  await expect(page.getByRole('radio', { name: 'Hand' })).toBeChecked();
  await expect(menu(page, 'Screen')).toHaveCount(0);
});

test('after a real right-click in a page, moving down to Delete and clicking it deletes the screen', async ({
  page,
}) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await page.locator('.device-label').first().click();
  // Zoomed to the screen, so the whole menu opens on it; then let the board come to rest.
  await page.keyboard.press('Shift+2');
  await page.waitForTimeout(800);
  const header = screen(page, 0).locator('.card-header');
  await header.click({ button: 'right', position: { x: 10, y: 5 } });
  await expect(menu(page, 'Screen')).toBeVisible();
  // As anyone does: straight down the menu to Delete, and click. A person takes a moment to get there, and aims at where
  // it is by then: the menu grows as it opens, so a row far down it isn't yet where it will be.
  await page.waitForTimeout(300);
  const del = await item(page, 'Delete').boundingBox();
  if (!del) throw new Error('no Delete');
  await page.mouse.move(del.x + 30, del.y + del.height / 2, { steps: 12 });
  await page.mouse.click(del.x + 30, del.y + del.height / 2);
  await expect(page.locator('.device')).toHaveCount(1);
});

test('a right press during a left drag changes nothing: the drag carries on and ends where it is let go, with no menu', async ({
  page,
}) => {
  await open(page);
  const grab = () => middle(page, '.device-label');
  // The same drag with nothing else pressed, for how far 80 px on screen is on the board.
  const [x0] = await placeOf(page, 0);
  const from = await grab();
  await dragTo(page, from, { x: from.x + 80, y: from.y });
  const [x1] = await placeOf(page, 0);
  expect(x1).toBeGreaterThan(x0);

  const again = await grab();
  await page.mouse.move(again.x, again.y);
  await page.mouse.down();
  await page.mouse.move(again.x + 40, again.y, { steps: 4 });
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.mouse.move(again.x + 80, again.y, { steps: 4 });
  await page.mouse.up();
  await expect(page.getByRole('menu')).toHaveCount(0);
  const [x2] = await placeOf(page, 0);
  expect(x2 - x1).toBeCloseTo(x1 - x0, 0);
});

test('Show at other sizes adds a set that drags together, Alt drags one alone, and it can be detached', async ({
  page,
}) => {
  await open(page);
  await page.locator('.device-label').first().click({ button: 'right' });
  await item(page, 'Show at other sizes').hover();
  await expect(menu(page, 'Show at other sizes')).toBeVisible();
  // The size it's at is ticked and can't be added again.
  await expect(page.getByRole('menuitemcheckbox', { name: 'Laptop', exact: true })).toBeDisabled();
  await page.getByRole('menuitemcheckbox', { name: 'Mobile', exact: true }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  const [x0, y0] = await placeOf(page, 0);
  const [x1, y1] = await placeOf(page, 1);
  expect(y1).toBe(y0);
  expect(x1).toBeGreaterThan(x0 + 1280);

  // Dragging either moves both.
  await page.keyboard.press('Shift+1');
  await page.waitForTimeout(500);
  const label = await middle(page, '.device:nth-child(1) .device-label');
  await dragTo(page, label, { x: label.x + 60, y: label.y + 40 });
  const [ax0, ay0] = await placeOf(page, 0);
  const [ax1, ay1] = await placeOf(page, 1);
  expect(ax0 - x0).toBeGreaterThan(0);
  expect(ax1 - x1).toBeCloseTo(ax0 - x0, 1);
  expect(ay1 - y1).toBeCloseTo(ay0 - y0, 1);

  // With Alt, just the one.
  const second = await middle(page, '.device:nth-child(2) .device-label');
  await page.keyboard.down('Alt');
  await dragTo(page, second, { x: second.x + 50, y: second.y });
  await page.keyboard.up('Alt');
  expect(await placeOf(page, 0)).toEqual([ax0, ay0]);
  expect((await placeOf(page, 1))[0]).toBeGreaterThan(ax1);

  // Detached, they go their own ways.
  await page.locator('.device-label').nth(1).click({ button: 'right' });
  await item(page, 'Detach from its sizes').click();
  const before = await placeOf(page, 1);
  const first = await middle(page, '.device:nth-child(1) .device-label');
  await dragTo(page, first, { x: first.x, y: first.y + 60 });
  expect(await placeOf(page, 1)).toEqual(before);
  await page.locator('.device-label').nth(1).click({ button: 'right' });
  await expect(item(page, 'Detach from its sizes')).toHaveCount(0);
});

test('the menu opens from the keyboard, is moved through with arrows, and closes with Esc', async ({ page }) => {
  await open(page);
  await page.locator('.device-name').first().click();
  // Out of the way: a row under the pointer becomes the current one, as in any menu.
  await page.mouse.move(5, 5);
  await page.keyboard.press('Shift+F10');
  await expect(menu(page, 'Screen')).toBeVisible();
  await expect(item(page, 'Duplicate')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  // Paste stays on with nothing copied in this tab: another tab's copy is on the system clipboard, which is read only on its click.
  await expect(item(page, 'Copy')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'Paste')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item(page, 'Duplicate as variant')).toBeFocused();
  // Into a submenu and back out.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(item(page, 'All sizes')).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(menu(page, 'Show at other sizes')).toHaveCount(0);
  await expect(item(page, 'Show at other sizes')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu(page, 'Screen')).toHaveCount(0);
  // Esc took the menu away, not the selection.
  await expect(page.locator('.device').first()).toHaveClass(/is-selected/);

  await page.keyboard.press('Shift+F10');
  await page.keyboard.press('Enter');
  await expect(page.locator('.device')).toHaveCount(2);
});

test("the empty board's menu adds things, and a note's menu acts on the note", async ({ page }) => {
  await open(page);
  const stage = await page.locator('.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  await page.mouse.click(stage.x + 20, stage.y + stage.height - 120, { button: 'right' });
  await expect(menu(page, 'Board')).toBeVisible();
  await item(page, 'Add note').click();
  await expect(page.locator('.note')).toHaveCount(1);
  await page.keyboard.type('Remember');
  await page.keyboard.press('Escape');

  await page.locator('.note').click({ button: 'right' });
  await expect(menu(page, 'Note').locator('.menu-heading')).toHaveText('Note');
  await page.getByRole('menuitemcheckbox', { name: 'Hide from AI' }).click();
  await expect(page.locator('.note-hide input')).toBeChecked();
  await page.locator('.note').click({ button: 'right' });
  await item(page, 'Duplicate').click();
  await expect(page.locator('.note')).toHaveCount(2);
  await expect(page.locator('.note p').nth(1)).toHaveText('Remember');
});

/** The camera has come to rest: a menu closes when the board moves under it. */
const cameraSettled = async (page: Page) => {
  let last = '';
  await expect
    .poll(async () => {
      const now = await view(page);
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
};

test('⌘C and ⌘V copy a screen and paste it, the menus paste, and a note is copied from its menu', async ({ page }) => {
  await open(page);
  // The browser keeps one clipboard for the whole run, so a copy an earlier test left there would paste here.
  await page.evaluate(() => navigator.clipboard.writeText('words from elsewhere'));
  const stage = await page.locator('.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  const empty = { x: stage.x + 20, y: stage.y + stage.height - 120 };

  // Nothing is copied yet, so there is nothing to paste: the menu's Paste is on (the clipboard is read when it's clicked)
  // and says so.
  await page.mouse.click(empty.x, empty.y, { button: 'right' });
  await item(page, 'Paste').click();
  await expect(page.locator('.app-down')).toContainText('Nothing is copied');
  await expect(page.locator('.device')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.device')).toHaveCount(1);

  // ⌘C on the selected screen, ⌘V with the pointer over the board: one more screen, selected, in one undo step.
  await page.locator('.device-label').first().click();
  await page.keyboard.press('ControlOrMeta+c');
  await page.mouse.move(empty.x, empty.y);
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-selected/);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(1);
  await cameraSettled(page);

  // The empty board's menu pastes it again, and a screen's own menu pastes beside the original.
  await page.mouse.click(empty.x, empty.y, { button: 'right' });
  await item(page, 'Paste').click();
  await expect(page.locator('.device')).toHaveCount(2);
  await cameraSettled(page);
  await page.locator('.device-label').first().click({ button: 'right' });
  await item(page, 'Paste').click();
  await expect(page.locator('.device')).toHaveCount(3);
  await cameraSettled(page);

  // A note: its menu copies it, and pastes a note with the same text.
  await page.keyboard.press('n');
  await page.keyboard.type('Remember');
  await page.keyboard.press('Escape');
  await page.locator('.note').click({ button: 'right' });
  await item(page, 'Copy').click();
  await page.locator('.note').click({ button: 'right' });
  await item(page, 'Paste').click();
  await expect(page.locator('.note')).toHaveCount(2);
  await expect(page.locator('.note p').nth(1)).toHaveText('Remember');
  await expect(page.locator('.device')).toHaveCount(3);

  // The menu's copy took over from the screen ⌘C copied before it, for the keys too.
  await page.keyboard.press('ControlOrMeta+v');
  await expect(page.locator('.note')).toHaveCount(3);
  await expect(page.locator('.device')).toHaveCount(3);
});

test('Copy name and Ask Claude in a screen’s menu bring the controls back when the interface is hidden', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  const hidden = () => expect(page.locator('.app')).toHaveClass(/ui-hidden/);
  const label = page.locator('.device-label').first();

  // Last on the Board tab, where there's no name control until the panel turns for it.
  await page.getByRole('tab', { name: 'Board' }).click();
  await page.keyboard.press('ControlOrMeta+\\');
  await hidden();
  await label.click({ button: 'right' });
  await expect(item(page, 'Copy name')).toBeEnabled();
  await expect(item(page, 'Ask Claude')).toBeEnabled();
  await item(page, 'Copy name').click();
  await expect(page.locator('.app')).not.toHaveClass(/ui-hidden/);
  await expect(page.locator('.copy-name')).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/ · \/ · Laptop$/);

  await page.keyboard.press('ControlOrMeta+\\');
  await hidden();
  await label.click({ button: 'right' });
  await item(page, 'Ask Claude').click();
  await expect(page.locator('.app')).not.toHaveClass(/ui-hidden/);
  await expect(page.getByLabel('Ask Claude', { exact: true })).toBeFocused();
});

test('a menu opened while the board is still gliding stays open', async ({ page }) => {
  await open(page);
  await page.keyboard.press('ControlOrMeta+\\');
  await expect(page.locator('.app')).toHaveClass(/ui-hidden/);
  // Sent straight into the glide: a click would first wait for the label to hold still.
  await page.locator('.device-label').first().dispatchEvent('contextmenu');
  await cameraSettled(page);
  await expect(menu(page, 'Screen')).toBeVisible();
});

test('right-clicking an element in a page offers Copy name, Ask Claude and Make a component for it, above the screen’s own rows', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  const header = screen(page, 0).locator('.card-header');
  const openOn = async () => {
    await page.waitForTimeout(1000); // a page's menu opens at most once a second
    await header.click({ button: 'right', position: { x: 10, y: 5 } });
    await expect(menu(page, 'Screen')).toBeVisible();
    await page.waitForTimeout(400); // and takes no click in its first moment
  };

  await openOn();
  await expect(menu(page, 'Screen').locator('.menu-heading')).toHaveText([
    'Element · Recent orders',
    'Screen · Laptop /',
  ]);
  await expect(menu(page, 'Screen').getByRole('menuitem').locator('.menu-label')).toHaveText([
    'Copy name',
    'Ask Claude',
    'Make a component…',
    'Duplicate',
    'Copy',
    'Paste',
    'Duplicate as variant',
    'Show at other sizes',
    'Screen size',
    'Reload',
    'Fit height',
    'Copy name',
    'Ask Claude',
    'Delete',
  ]);
  // Opening it picks nothing: only a click on a row does.
  await expect(page.locator('.sel-name')).toHaveCount(0);

  await item(page, 'Copy name: Recent orders').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Recent orders · / · Laptop');

  // Asking opens the box about the element, with something else selected before.
  await page.locator('.device-label').first().click();
  await openOn();
  await item(page, 'Ask Claude: Recent orders').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await expect(page.locator('.ask-bar textarea')).toBeFocused();
  await page.keyboard.press('Escape');

  // And with another element of the same screen selected, which taking the menu up lets go of.
  await screen(page, 0).locator('.lede').click();
  await expect(page.locator('.sel-name')).not.toHaveText('div.card-header');
  await openOn();
  await item(page, 'Ask Claude: Recent orders').click();
  await expect(page.locator('.ask-bar textarea')).toBeFocused();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  await page.waitForTimeout(500); // nothing the page says late takes it away again
  await expect(page.locator('.ask-bar textarea')).toBeFocused();
  await page.keyboard.press('Escape');

  // The screen's own Copy name is still the screen's.
  await openOn();
  await item(page, 'Copy name').click();
  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toMatch(/^(?!Recent orders).* · \/ · Laptop$/);

  // On the page itself there is no element, and the menu is the screen's alone.
  await page.waitForTimeout(1000);
  const frame = await page.locator('.device iframe').first().boundingBox();
  if (!frame) throw new Error('no screen');
  await page.mouse.click(frame.x + 3, frame.y + frame.height - 3, { button: 'right' });
  await expect(menu(page, 'Screen').locator('.menu-heading')).toHaveText('Screen · Laptop /');
});

test('an element’s Copy name copies while Claude is working too, when a pick leaves its conversation showing', async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  const asked = await request.post('/__canvas/api/claude/ask', { data: { prompt: 'run commands', mode: 'change' } });
  expect(asked.ok()).toBe(true);
  await expect(page.locator('.claude-approval')).toContainText('ls');
  await page.evaluate(() => navigator.clipboard.writeText('before'));

  const choose = async (row: string) => {
    await page.waitForTimeout(1000); // a page's menu opens at most once a second
    await screen(page, 0)
      .locator('.card-header')
      .click({ button: 'right', position: { x: 10, y: 5 } });
    await expect(menu(page, 'Screen')).toBeVisible();
    await page.waitForTimeout(400); // and takes no click in its first moment
    await item(page, `${row}: Recent orders`).click();
  };
  await choose('Copy name');
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe('Recent orders · / · Laptop');
  await choose('Ask Claude');
  await expect(page.locator('.ask-bar textarea')).toBeFocused();
});

// A run left waiting would hold up every flow after it.
test.afterEach(({ request }) => request.post('/__canvas/api/claude/stop'));
