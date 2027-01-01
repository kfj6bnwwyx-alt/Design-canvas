import { clearBoardBeforeEach, inspectorStarted, openOutline, screen, screenSettled } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// The outline's Layers tab (SPEC.md "Layers"): the selected screen's elements as a tree.

clearBoardBeforeEach();

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
});
test.afterEach(() => expect(errors).toEqual([]));

/** A board of one screen showing the fixture page, with nothing selected; `spare` adds a second, so one can go. */
async function openFixture(page: Page, spare = false) {
  const first = { id: 'f_layers', path: '/layers-tree.html', device: 'Laptop', x: 0, y: 0 };
  const second = { id: 'f_spare', path: '/', device: 'Mobile', x: 1400, y: 0 };
  const board = { version: 2, frames: spare ? [first, second] : [first] };
  await page.request.post('/__canvas/api/board/saved', { data: { ...board, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('h1')).toHaveText('Layers fixture');
  await inspectorStarted(page, 0);
}

const outline = (page: Page) => page.locator('aside.panel');
/** The row for what is selected: the tree says it, the controls being another tab. */
const picked = (page: Page) => tree(page).locator('[role="treeitem"][aria-selected="true"]');
const row = (page: Page, name: string | RegExp) => page.getByRole('treeitem', { name });
const filter = (page: Page) => page.getByRole('searchbox', { name: 'Filter layers' });
const tree = (page: Page) => page.getByRole('tree', { name: 'Layers' });

async function selectScreen(page: Page) {
  await page.locator('.device-label').first().click();
  await expect(page.locator('.device.is-selected')).toHaveCount(1);
}

/** The screen selected and its Layers tab open, with the rows of the body read. */
async function openLayers(page: Page, spare = false) {
  await openFixture(page, spare);
  await selectScreen(page);
  await openOutline(page);
  await page.getByRole('tab', { name: 'Layers' }).click();
  await expect(row(page, 'main')).toBeVisible();
  await screenSettled(page, 0);
}

/** Open a row by its arrow. */
async function openRow(page: Page, name: string | RegExp) {
  await row(page, name).locator('.layers-arrow').click();
  await expect(row(page, name)).toHaveAttribute('aria-expanded', 'true');
}

/** The name of the row the tree's keys are on. */
const cursorName = (page: Page) =>
  tree(page).evaluate((el) => {
    const id = el.getAttribute('aria-activedescendant');
    return id ? document.getElementById(id)?.getAttribute('aria-label') : null;
  });

test('shows the selected screen’s elements, and selects the one picked', async ({ page }) => {
  await openLayers(page);
  await expect(page.getByRole('tab', { name: 'Layers' })).toHaveAttribute('aria-selected', 'true');
  await expect(outline(page).locator('.layers-screen')).toContainText('/layers-tree.html');
  await expect(row(page, 'header')).toHaveAttribute('aria-level', '1');
  await expect(row(page, 'main')).toHaveAttribute('aria-expanded', 'false');

  await openRow(page, 'main');
  // The wrappers are folded into the paragraph, the drawer says it's hidden, and the list says what it left out.
  await expect(row(page, /^Deeply wrapped words, p/)).toHaveAttribute('aria-level', '2');
  await expect(row(page, /^nav\.drawer, hidden/)).toBeVisible();
  await openRow(page, /^ul\.items/);
  await expect(row(page, /^ul\.items/)).toContainText('50 more not shown');
  await openRow(page, 'fixture-badge');
  await expect(row(page, /^Inside the shadow/)).toBeVisible();

  await row(page, /^Deeply wrapped words, p/).click();
  await expect(picked(page)).toHaveAccessibleName(/^Deeply wrapped words, p/);
  await expect(row(page, /^Deeply wrapped words, p/)).toHaveAttribute('aria-selected', 'true');
});

test('selects an element covered by another', async ({ page }) => {
  await openFixture(page);
  await selectScreen(page);
  await page.keyboard.press('o');
  await expect(page.getByRole('searchbox', { name: 'Filter the board' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('tab', { name: 'Board' })).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Layers' })).toBeFocused();
  await expect(row(page, 'main')).toBeVisible();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(filter(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tree(page)).toBeFocused();

  /** Down to the row, then right to open it. */
  const downTo = async (name: RegExp) => {
    await expect
      .poll(async () => {
        const at = await cursorName(page);
        if (at && name.test(at)) return true;
        await page.keyboard.press('ArrowDown');
        return false;
      })
      .toBe(true);
  };
  for (const name of [/^main$/, /^section/, /^div\.stack/]) {
    await downTo(name);
    await page.keyboard.press('ArrowRight');
    await expect(row(page, name)).toHaveAttribute('aria-expanded', 'true');
  }
  await downTo(/^The covered card/);
  await page.keyboard.press('Enter');
  await expect(picked(page)).toHaveAccessibleName(/^The covered card/);
  await page.getByRole('tab', { name: 'Controls' }).click();
  await expect(page.locator('.sel-name')).toHaveText('div.card');
  await expect(page.locator('.field[title="font-size"] input')).toBeVisible();
});

test('picking on the page opens the way to its row', async ({ page }) => {
  await openLayers(page);
  await expect(row(page, /^The sheet on top/)).toHaveCount(0);
  await screen(page, 0).locator('.sheet').click();
  await expect(picked(page)).toHaveAccessibleName(/^The sheet on top/);
  await expect(row(page, /^The sheet on top/)).toHaveAttribute('aria-selected', 'true');
  await expect(row(page, /^The sheet on top/)).toBeInViewport();
});

test('outlines the row’s element on the page, and stops when the pointer leaves', async ({ page }) => {
  await openLayers(page);
  // The part of the screen the panel doesn't lie over: what the panel shows changes with the tab.
  const stage = await page.locator('main.stage').boundingBox();
  const side = await page.locator('aside.panel').boundingBox();
  const shown = await page.locator('.device iframe').first().boundingBox();
  if (!stage || !side || !shown) throw new Error('not on screen');
  const x = stage.x + 40;
  // Nor the panel's shadow, which isn't drawn the same to the last bit each time.
  const clip = { x, y: shown.y, width: side.x - 60 - x, height: 300 };
  const picture = () => page.screenshot({ clip });
  // Taken before anything has been pointed at, so it can't hold an outline that is still on its way out.
  const before = await picture();
  await openRow(page, 'main');
  await page.mouse.move(700, 850);
  await expect.poll(async () => (await picture()).equals(before), { message: 'clear' }).toBe(true);
  await row(page, /^section/).hover();
  await expect.poll(async () => (await picture()).equals(before), { message: 'outlined' }).toBe(false);
  await page.mouse.move(700, 850);
  await expect.poll(async () => (await picture()).equals(before), { message: 'cleared' }).toBe(true);

  // The cursor resting on a row outlines it too, until the tab changes. The arrow's click left the tree focused, and
  // focusing what has the focus says nothing, so it is let go first.
  await tree(page).blur();
  await tree(page).focus();
  await expect.poll(async () => (await picture()).equals(before)).toBe(false);
  await page.getByRole('tab', { name: 'Board' }).click();
  await expect.poll(async () => (await picture()).equals(before)).toBe(true);
});

test('a row’s tag gives way before its name does', async ({ page }) => {
  await openLayers(page);
  await openRow(page, 'header');
  await page.getByRole('separator', { name: 'Resize the panel' }).press('Home');
  const name = row(page, /^#1042/).locator('.layers-name');
  // An ellipsis takes characters for a shortfall of any size, so compare the text's width with its box's exactly.
  const short = () =>
    name.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return text.getBoundingClientRect().width - el.getBoundingClientRect().width;
    });
  await expect.poll(short).toBeLessThanOrEqual(0);
});

test('finds an element by its text that isn’t open', async ({ page }) => {
  await openLayers(page);
  await filter(page).fill('covered card');
  const found = row(page, /^The covered card/);
  await expect(found).toBeVisible();
  await expect(row(page, 'header')).toHaveCount(0);
  await found.click();
  await expect(picked(page)).toHaveAccessibleName(/^The covered card/);

  await filter(page).fill('zzzz');
  await expect(outline(page).getByText('Nothing matches')).toBeVisible();
  // Clearing it shows the tree again, opened to what's selected.
  await filter(page).fill('');
  await expect(row(page, 'header')).toBeVisible();
  await expect(found).toHaveAttribute('aria-selected', 'true');
});

test('keeps its open rows and cursor while the page adds items', async ({ page }) => {
  await openLayers(page);
  await openRow(page, 'main');
  await openRow(page, /^ul\.items/);
  await tree(page).focus();
  await page.keyboard.press('End');
  await page.keyboard.press('ArrowUp');
  const at = await cursorName(page);
  expect(at).toContain('Item 199');
  const scrolled = () => tree(page).evaluate((el) => el.scrollTop);
  const top = await scrolled();

  await screen(page, 0)
    .locator('#adder')
    .evaluate((b: HTMLButtonElement) => b.click());
  // It reads again while the page goes on adding.
  await expect(row(page, /^ul\.items/)).toContainText(/(7\d|[89]\d|\d{3}) more not shown/);
  await expect(row(page, /^ul\.items/)).toHaveAttribute('aria-expanded', 'true');
  expect(await cursorName(page)).toBe(at);
  expect(await scrolled()).toBe(top);
});

test('typing goes to the filter, and ⌫ deletes nothing', async ({ page }) => {
  await openLayers(page);
  await tree(page).focus();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Delete');
  await page.keyboard.press('r');
  await expect(filter(page)).toBeFocused();
  await expect(filter(page)).toHaveValue('r');
  await expect(page.getByRole('radio', { name: 'Draw a screen' })).toHaveAttribute('aria-checked', 'false');
  await filter(page).fill('');
  await page.getByRole('tab', { name: 'Layers' }).click();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('c');
  await expect(filter(page)).toHaveValue('c');
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.locator('.device')).toHaveCount(1);
});

test('with nothing selected it says to select a screen, and so when the screen is deleted', async ({ page }) => {
  await openFixture(page, true);
  await openOutline(page);
  await page.getByRole('tab', { name: 'Layers' }).click();
  const says = outline(page).getByText('Select a screen to see its layers');
  await expect(says).toBeVisible();
  await selectScreen(page);
  await expect(row(page, 'main')).toBeVisible();
  await expect(says).toHaveCount(0);
  await page.keyboard.press('Delete');
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(says).toBeVisible();
  await expect(tree(page)).toHaveCount(0);
});

test('picking a row whose element has just gone selects nothing, and the row goes', async ({ page }) => {
  await openLayers(page);
  await openRow(page, 'main');
  const gone = row(page, /^Deeply wrapped words/);
  const at = await gone.boundingBox();
  if (!at) throw new Error('no row');
  // The page is told of at most twice a second: after one change is heard, the next waits.
  await screen(page, 0)
    .locator('header')
    .evaluate((el) => el.setAttribute('aria-label', 'Top'));
  await expect(row(page, 'Top, header')).toBeVisible();
  await screen(page, 0)
    .locator('#deep')
    .evaluate((el) => el.remove());
  await page.mouse.click(at.x + 60, at.y + at.height / 2);
  await expect(gone).toHaveCount(0);
  await expect(page.locator('.device.is-selected')).toHaveCount(1);
  await expect(picked(page)).toHaveCount(0);
  await expect(row(page, 'main')).toHaveAttribute('aria-expanded', 'true');
});

test('a form whose fields are named children and id is picked like any element', async ({ page }) => {
  await openLayers(page);
  await openRow(page, 'main');
  await row(page, /^form\.odd/).click();
  await expect(picked(page)).toHaveAccessibleName(/^form\.odd/);
  await openRow(page, /^form\.odd/);
  await row(page, /^Words in the form/).click();
  await expect(picked(page)).toHaveAccessibleName(/^Words in the form/);
});

/** While on, the canvas hears no tree from any screen, as when a page is between loading and answering. */
const holdTrees = (page: Page, on: boolean) => page.evaluate((v) => Object.assign(window, { holdTrees: v }), on);

test('keeps the keyboard while the page loads again, and while it doesn’t answer', async ({ page }) => {
  await page.addInitScript(() => {
    const hold = (e: MessageEvent) => {
      if ((window as { holdTrees?: boolean }).holdTrees && e.data?.type === 'tree-read') e.stopImmediatePropagation();
    };
    if (window === window.top) window.addEventListener('message', hold, true);
  });
  await openLayers(page, true);
  await tree(page).focus();
  const reload = () =>
    screen(page, 0)
      .locator('body')
      .evaluate(() => location.reload());
  const kept = async () => {
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await expect(page.locator('.device')).toHaveCount(2);
    await expect(tree(page)).toBeFocused();
  };

  await holdTrees(page, true);
  await reload();
  await expect(page.getByRole('treeitem')).toHaveCount(0);
  await kept();
  await expect(tree(page)).not.toHaveAttribute('aria-activedescendant');
  await expect(outline(page).getByText("This screen isn't answering")).toBeVisible();
  await kept();

  await holdTrees(page, false);
  await reload();
  await expect(row(page, 'main')).toBeVisible();
  await kept();
  const first = await cursorName(page);
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => cursorName(page)).not.toBe(first);
});

test('keeps the keyboard when the filter stops matching what the page has', async ({ page }) => {
  await openLayers(page, true);
  await filter(page).fill('covered card');
  await expect(row(page, /^The covered card/)).toBeVisible();
  await tree(page).focus();
  await screen(page, 0)
    .locator('#covered')
    .evaluate((el) => el.remove());
  await expect(outline(page).getByText('Nothing matches')).toBeVisible();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(tree(page)).toBeFocused();
});

test('keeps the focus in the panel when the screen is taken off the board', async ({ page }) => {
  await openLayers(page, true);
  await tree(page).focus();
  const saved = (await (await page.request.get('/__canvas/api/board/saved')).json()) as { frames: { id: string }[] };
  const board = { ...saved, frames: saved.frames.filter((f) => f.id !== 'f_layers') };
  await page.request.post('/__canvas/api/board/saved', { data: board });
  await expect(outline(page).getByText('Select a screen to see its layers')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Layers' })).toBeFocused();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(1);
  // With no filter to type in, a letter is the board's: O closes the panel.
  await page.keyboard.press('o');
  await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
});

/** The screen's Layers tab with an element of it selected, and `main` open. */
async function openWithElement(page: Page) {
  await openLayers(page, true);
  await openRow(page, 'main');
  await row(page, /^Deeply wrapped words, p/).click();
  await expect(picked(page)).toHaveAccessibleName(/^Deeply wrapped words, p/);
}

/** Nothing was typed into the board: the same screens, no note or heading, and the tool it had. */
async function boardUntouched(page: Page, screens = 2) {
  await expect(page.locator('.device')).toHaveCount(screens);
  await expect(page.locator('.note, .heading')).toHaveCount(0);
  await expect(page.getByRole('radio', { name: 'Draw a screen' })).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByRole('radio', { name: 'Comment' })).toHaveAttribute('aria-checked', 'false');
}

const saysSelect = (page: Page) => outline(page).getByText('Select a screen to see its layers');

/** The page loaded again under a selected element while the filter is typed in. */
async function reloadWhileTyping(page: Page) {
  await openWithElement(page);
  await filter(page).focus();
  await page.keyboard.type('cove');
  await expect(row(page, /^The covered card/)).toBeVisible();
  await screen(page, 0)
    .locator('body')
    .evaluate(() => location.reload());
  // The element went with its page.
  await expect(picked(page)).toHaveCount(0);
  // The tree empties while the page loads: its row back says the new page is read.
  await expect(row(page, /^The covered card/)).toHaveAttribute('aria-selected', 'false');
}

test('stays on the screen, and in the filter, when its page loads again under the selected element', async ({
  page,
}) => {
  await reloadWhileTyping(page);
  await expect(filter(page)).toBeFocused();
  await page.keyboard.type('red c');
  await expect(filter(page)).toHaveValue('covered c');
  await expect(row(page, /^The covered card/)).toBeVisible();
  await expect(saysSelect(page)).toHaveCount(0);
  await boardUntouched(page);
  await expect(page.locator('.device.is-selected')).toHaveCount(0);
});

test('stays on the screen, with its open rows, when the app replaces the selected element', async ({ page }) => {
  await openWithElement(page);
  await openRow(page, /^ul\.items/);
  await screen(page, 0)
    .locator('#deep')
    .evaluate((el) => el.replaceWith(el.cloneNode(true)));
  await expect(picked(page)).toHaveCount(0);
  await expect(saysSelect(page)).toHaveCount(0);
  await expect(row(page, /^ul\.items/)).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, 'main')).toHaveAttribute('aria-expanded', 'true');
  await expect(row(page, /^Deeply wrapped words, p/)).toHaveAttribute('aria-selected', 'false');
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(2);
});

for (const way of ['Esc', 'a click on the empty board']) {
  test(`${way} after the element went by itself lets go of its screen`, async ({ page }) => {
    await reloadWhileTyping(page);
    await expect(row(page, /^The covered card/)).toBeVisible();
    if (way === 'Esc') {
      await filter(page).blur();
      await page.keyboard.press('Escape');
    } else {
      // The bare board between the two screens, which is clear of both panels.
      const [first, second] = [
        await page.locator('.device').nth(0).boundingBox(),
        await page.locator('.device').nth(1).boundingBox(),
      ];
      if (!first || !second) throw new Error('no screens');
      await page.mouse.click((first.x + first.width + second.x) / 2, first.y + 200);
    }
    await expect(saysSelect(page)).toBeVisible();
    await expect(tree(page)).toHaveCount(0);
    await boardUntouched(page);
  });
}

test('letters typed as the screen is taken off the board stay off the board until something else is done', async ({
  page,
}) => {
  await openLayers(page, true);
  await filter(page).focus();
  await page.keyboard.type('co');
  const saved = (await (await page.request.get('/__canvas/api/board/saved')).json()) as { frames: { id: string }[] };
  const board = { ...saved, frames: saved.frames.filter((f) => f.id !== 'f_layers') };
  await page.request.post('/__canvas/api/board/saved', { data: board });
  await expect(saysSelect(page)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Layers' })).toBeFocused();
  await page.keyboard.type('vero');
  await page.keyboard.press('Shift+H');
  await expect(page.getByRole('tab', { name: 'Layers' })).toHaveAttribute('aria-selected', 'true');
  await boardUntouched(page, 1);
  // Once the person tabs away and back, a letter is the board's again: O closes the panel.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('tab', { name: 'Layers' })).toBeFocused();
  await page.keyboard.press('o');
  await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
});

for (const tab of ['Layers', 'Board']) {
  test(`⌫ deletes nothing after a click on a bare part of the panel, on the ${tab} tab`, async ({ page }) => {
    await openLayers(page, true);
    await page.getByRole('tab', { name: tab }).click();
    // The head beside the close button, which holds nothing to press on either tab.
    const close = await page.getByRole('button', { name: 'Hide panel' }).boundingBox();
    if (!close) throw new Error('no close button');
    await page.mouse.click(close.x - 4, close.y + close.height / 2);
    await expect(page.locator('.device.is-selected')).toHaveCount(1);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    await expect(page.locator('.device')).toHaveCount(2);
    // A key the panel answers, so both deletes have been heard by now.
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tab', { name: 'Controls' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('.device')).toHaveCount(2);
  });
}

test('⌫ deletes a screen chosen in the Board tab’s list', async ({ page }) => {
  await openLayers(page, true);
  await page.getByRole('tab', { name: 'Board' }).click();
  await outline(page).getByRole('option').first().click();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(1);
});
