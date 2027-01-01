import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {
  clearBoardBeforeEach,
  clearComments,
  inspectorStarted,
  open,
  screen,
  screenSettled,
  takeBackEdits,
  view,
} from './helpers.ts';
import { type APIRequestContext, expect, type Locator, type Page, test } from './test.ts';

// The bar of everyday controls at a picked element, which every other flow runs without (test.ts).
clearBoardBeforeEach();
test.use({ elementBar: 'on', viewport: { width: 1440, height: 900 } });

const clearEdits = (page: Page) => takeBackEdits(page.request);
test.afterEach(({ page }) => clearEdits(page));

const bar = (page: Page) => page.getByRole('group', { name: 'Quick controls' });
const right = (page: Page) => page.locator('aside.panel');
const tab = (page: Page, name: string) => right(page).getByRole('tab', { name });
const panelSize = (page: Page) => right(page).locator('.field[title="font-size"] input');
const barSize = (page: Page) => bar(page).getByRole('textbox', { name: 'Font size' });
const askIcon = (page: Page) => page.getByRole('button', { name: 'Ask Claude about this' });
const title = (page: Page) => screen(page, 0).locator('h1');

async function box(target: Locator) {
  const found = await target.boundingBox();
  if (!found) throw new Error(`${target} isn't on screen`);
  return found;
}

/** The bar over the element's middle, and clear of it above. */
const isAbove = (page: Page, element: Locator) =>
  expect(async () => {
    const [over, at] = [await box(bar(page)), await box(element)];
    expect(over.y + over.height).toBeLessThanOrEqual(at.y);
    expect(Math.abs(over.x + over.width / 2 - (at.x + at.width / 2))).toBeLessThan(2);
  }).toPass();

async function pick(page: Page, selector: string) {
  await open(page);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await screen(page, 0).locator(selector).first().click();
}

async function pickTitle(page: Page) {
  await pick(page, 'h1');
  await expect(bar(page)).toBeVisible();
}

/** The wheel over bare board, below the screen. */
async function wheel(page: Page, dy: number) {
  const stage = await box(page.locator('.stage'));
  await page.mouse.move(stage.x + 20, stage.y + stage.height - 100);
  const before = await view(page);
  await page.mouse.wheel(0, dy);
  await expect.poll(() => view(page)).not.toBe(before);
}

test('a picked title has its bar above it, and a change there is the panel’s', async ({ page }) => {
  await pickTitle(page);
  await isAbove(page, title(page));
  await expect(barSize(page)).toHaveValue('28');
  await expect(bar(page)).not.toBeFocused();

  await barSize(page).press('ArrowUp');
  await expect(title(page)).toHaveCSS('font-size', '29px');
  await expect(panelSize(page)).toHaveValue('29');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
});

test('a heading at the top of a screen leaves the screen’s name readable', async ({ page }) => {
  await pickTitle(page);
  const name = page.locator('.device-label').first().locator('> span:visible');
  const clear = () =>
    expect(async () => {
      const over = await box(bar(page));
      for (const part of await name.all()) {
        const at = await box(part);
        const across = over.x < at.x + at.width && over.x + over.width > at.x;
        expect(across && over.y < at.y + at.height && over.y + over.height > at.y).toBe(false);
      }
    }).toPass({ timeout: 3000 });
  // At each zoom, out to where the bar is wider than the space beside the heading.
  for (let step = 0; step < 3; step++) {
    const before = await view(page);
    await page.keyboard.press('ControlOrMeta+-');
    await expect.poll(() => view(page)).not.toBe(before);
    await screenSettled(page, 0);
    await clear();
  }
});

/** A title taller than the board, brought up under its top, so the bar at it has room only inside it. */
async function tallTitle(page: Page) {
  await open(page);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await title(page).evaluate((h1) => {
    h1.style.height = '3000px';
  });
  await screenSettled(page, 0);
  await panTo(page, title(page), { x: middle(await box(title(page))).x, y: 80 });
}

test('the second click of a double-click goes through a bar that has come up inside its element', async ({ page }) => {
  await tallTitle(page);
  const at = await box(title(page));
  // How many presses the bar is given: a press the page is given isn't heard by the canvas's window.
  await page.evaluate(() => {
    const w = window as { barPresses?: number };
    w.barPresses = 0;
    addEventListener(
      'pointerdown',
      (e) => {
        if ((e.target as Element).closest('.element-bar')) w.barPresses = (w.barPresses ?? 0) + 1;
      },
      true,
    );
  });
  const presses = () => page.evaluate(() => (window as { barPresses?: number }).barPresses);
  // Under where the bar will be.
  const spot = { x: at.x + at.width / 2, y: at.y + 28 };
  await page.mouse.click(spot.x, spot.y);
  await expect(bar(page)).toBeVisible();
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  expect(await presses()).toBe(0);

  // Then it is a bar like any other, under the same pointer.
  const over = await box(bar(page));
  expect(spot.y).toBeGreaterThan(over.y);
  expect(spot.y).toBeLessThan(over.y + over.height);
  await expect
    .poll(() => page.evaluate((p) => !!document.elementFromPoint(p.x, p.y)?.closest('.element-bar'), spot))
    .toBe(true);
  await barSize(page).click();
  await expect(barSize(page)).toBeFocused();
  expect(await presses()).toBe(1);
});

test('a card gets fill, radius and space, and its margin changes from Space', async ({ page }) => {
  await pick(page, '.card-header');
  await right(page).getByRole('button', { name: 'Select parent' }).click();
  await expect(page.locator('.sel-name')).toHaveText('section.card');
  await expect(bar(page).locator('.color-label')).toHaveText('Fill');
  await expect(bar(page).getByRole('textbox', { name: 'Border radius' })).toHaveValue('8');
  await expect(bar(page).getByRole('textbox', { name: 'Font size' })).toHaveCount(0);

  const space = bar(page).getByRole('button', { name: /^Space/ });
  await expect(space).toHaveText('Space 0');
  await space.click();
  const rows = page.getByRole('dialog', { name: 'Space' });
  await rows.getByRole('textbox', { name: 'Margin bottom' }).press('Shift+ArrowUp');
  await expect(screen(page, 0).locator('.card')).toHaveCSS('margin-bottom', '10px');
  await expect(space).toHaveText('Space 0 0 10 0');
  await expect(space).toHaveClass(/is-changed/);
  // The rows stay open while the element changes size under them.
  await expect(rows).toBeVisible();

  // Esc closes them alone, and the element stays picked.
  await page.keyboard.press('Escape');
  await expect(rows).toHaveCount(0);
  await expect(space).toBeFocused();
  await expect(bar(page)).toBeVisible();
});

test('Space opens away from a box, and leaves it in view', async ({ page }) => {
  await pick(page, '.card-header');
  await right(page).getByRole('button', { name: 'Select parent' }).click();
  await expect(page.locator('.sel-name')).toHaveText('section.card');
  const card = screen(page, 0).locator('.card');
  await isAbove(page, card);
  await bar(page)
    .getByRole('button', { name: /^Space/ })
    .click();
  const [list, at] = [await box(page.getByRole('dialog', { name: 'Space' })), await box(card)];
  expect(list.y + list.height).toBeLessThanOrEqual(at.y);
});

test('it follows the board as it pans, zooms and Claude’s panel goes, and is gone with its element', async ({
  page,
}) => {
  await pickTitle(page);
  await wheel(page, 40);
  await isAbove(page, title(page));

  const before = await view(page);
  await page.keyboard.press('ControlOrMeta+-');
  await expect.poll(() => view(page)).not.toBe(before);
  await screenSettled(page, 0);
  await isAbove(page, title(page));

  await page.getByRole('complementary', { name: 'Claude' }).getByRole('button', { name: 'Close' }).click();
  await screenSettled(page, 0);
  await isAbove(page, title(page));

  await wheel(page, 2000);
  await expect(bar(page)).toHaveCount(0);
  await wheel(page, -2000);
  await isAbove(page, title(page));
});

test('a size typed in the bar is applied as the board takes its element off', async ({ page }) => {
  await pickTitle(page);
  await barSize(page).fill('40');
  await wheel(page, 2000);
  await expect(bar(page)).toHaveCount(0);
  await expect(title(page)).toHaveCSS('font-size', '40px');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
});

test('a list open in the bar closes as the board moves', async ({ page }) => {
  await pickTitle(page);
  await bar(page)
    .getByRole('button', { name: /^Space/ })
    .click();
  const rows = page.getByRole('dialog', { name: 'Space' });
  await expect(rows).toBeVisible();
  await wheel(page, 40);
  await expect(rows).toHaveCount(0);
  await isAbove(page, title(page));
});

test('All controls opens the closed panel, and leaves Layers', async ({ page }) => {
  await pickTitle(page);
  const all = bar(page).getByRole('button', { name: 'All controls' });
  await right(page).getByRole('button', { name: 'Hide panel' }).click();
  await expect(right(page)).toBeHidden();
  await all.click();
  await expect(tab(page, 'Controls')).toHaveAttribute('aria-selected', 'true');
  await expect(tab(page, 'Controls')).toBeFocused();

  await tab(page, 'Layers').click();
  await expect(tab(page, 'Layers')).toHaveAttribute('aria-selected', 'true');
  await all.click();
  await expect(tab(page, 'Controls')).toHaveAttribute('aria-selected', 'true');
});

test('Ask opens the box under the element, and Esc brings the bar back on Ask', async ({ page }) => {
  await pickTitle(page);
  await expect(askIcon(page)).toHaveCount(0);
  await bar(page).getByRole('button', { name: 'Ask' }).click();
  const message = page.getByRole('textbox', { name: 'Ask Claude' });
  await expect(message).toBeFocused();
  await expect(bar(page)).toHaveCount(0);
  const [under, element] = [await box(page.locator('.ask-bar')), await box(title(page))];
  expect(under.y).toBeGreaterThanOrEqual(element.y + element.height);

  await message.press('Escape');
  await expect(bar(page).getByRole('button', { name: 'Ask' })).toBeFocused();
});

// That ⌫ on the bar deletes nothing is a unit test (elementBarView.test.ts): with an element picked the board has
// nothing for ⌫ to delete, so a flow couldn't fail on it.
test('the focus doesn’t fall to the body as the bar goes', async ({ page }) => {
  await pickTitle(page);
  await bar(page).getByRole('button', { name: 'All controls' }).focus();
  await wheel(page, 3000);
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('.focus-rest')).toBeFocused();
});

/** Pan so that `element`'s middle across, and its top, come to `to` on the window. */
async function panTo(page: Page, element: Locator, to: { x: number; y: number }) {
  const at = await box(element);
  const stage = await box(page.locator('.stage'));
  await page.mouse.move(stage.x + 20, stage.y + stage.height - 100);
  const before = await view(page);
  await page.mouse.wheel(at.x + at.width / 2 - to.x, at.y - to.y);
  await expect.poll(() => view(page)).not.toBe(before);
  await screenSettled(page, 0);
}

const middle = (b: { x: number; y: number; width: number; height: number }) => ({
  x: b.x + b.width / 2,
  y: b.y + b.height / 2,
});

for (const [button, name] of [
  [/^Add more$/, 'Add'],
  [/^Show or hide$/, 'Show or hide'],
  [/^Zoom, /, 'Zoom'],
] as const) {
  test(`the ${name} menu is over the bar at an element low on the board`, async ({ page }) => {
    await pickTitle(page);
    await page.getByRole('button', { name: button }).click();
    const menu = page.getByRole('menu', { name, exact: true });
    const open = await box(menu);
    // The element goes just under the middle of the menu, so the bar over it lies in the menu.
    await panTo(page, title(page), { x: middle(open).x, y: middle(open).y + 30 });
    await expect(menu).toBeVisible();
    const over = await box(bar(page));
    const x = Math.max(over.x, open.x) + 4;
    const y = middle(over).y;
    expect(x).toBeLessThan(Math.min(over.x + over.width, open.x + open.width));
    expect(y).toBeGreaterThan(open.y);
    expect(y).toBeLessThan(open.y + open.height);
    expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.menu'), [x, y])).toBe(true);
  });
}

test('Esc in a field of Space discards what was typed, and a press outside applies it', async ({ page }) => {
  await pickTitle(page);
  const space = bar(page).getByRole('button', { name: /^Space/ });
  const rows = page.getByRole('dialog', { name: 'Space' });
  const bottom = rows.getByRole('textbox', { name: 'Margin bottom' });
  await space.click();
  await bottom.fill('40');
  await bottom.press('Escape');
  await expect(bottom).toHaveValue('4');
  await expect(rows).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(rows).toHaveCount(0);
  await expect(title(page)).toHaveCSS('margin-bottom', '4px');

  await space.click();
  await bottom.fill('40');
  await page.locator('aside.panel .sel-name').click();
  await expect(rows).toHaveCount(0);
  await expect(title(page)).toHaveCSS('margin-bottom', '40px');
});

test('a wheel over the Space list pans the board, and the list closes', async ({ page }) => {
  await pickTitle(page);
  await bar(page)
    .getByRole('button', { name: /^Space/ })
    .click();
  const rows = page.getByRole('dialog', { name: 'Space' });
  const at = middle(await box(rows));
  await page.mouse.move(at.x, at.y);
  const before = await view(page);
  await page.mouse.wheel(0, 40);
  await expect.poll(() => view(page)).not.toBe(before);
  await expect(rows).toHaveCount(0);
});

test('the Space list is inside the window near each of its edges', async ({ page }) => {
  await pickTitle(page);
  const stage = await box(page.locator('.stage'));
  const spots = [
    { x: stage.x + 30, y: 400 },
    { x: stage.x + stage.width - 30, y: 400 },
    { x: stage.x + stage.width / 2, y: 70 },
    { x: stage.x + stage.width / 2, y: stage.y + stage.height - 90 },
  ];
  for (const spot of spots) {
    await panTo(page, title(page), spot);
    await bar(page)
      .getByRole('button', { name: /^Space/ })
      .click();
    const rows = await box(page.getByRole('dialog', { name: 'Space' }));
    expect(rows.x).toBeGreaterThanOrEqual(0);
    expect(rows.y).toBeGreaterThanOrEqual(0);
    expect(rows.x + rows.width).toBeLessThanOrEqual(1440);
    expect(rows.y + rows.height).toBeLessThanOrEqual(900);
    await page.keyboard.press('Escape');
  }
});

test('the bar stays put while a label is scrubbed', async ({ page }) => {
  // A button is as wide as its words, so a bigger one has its middle elsewhere, where the bar would follow it.
  await pick(page, '.button');
  const button = screen(page, 0).locator('.button').first();
  const [before, narrow] = [await box(bar(page)), await box(button)];
  const label = middle(await box(bar(page).locator('.field-label').first()));
  await page.mouse.move(label.x, label.y);
  await page.mouse.down();
  await page.mouse.move(label.x + 60, label.y);
  await expect.poll(async () => (await box(button)).width).toBeGreaterThan(narrow.width + 10);
  await screenSettled(page, 0);
  expect(await box(bar(page))).toMatchObject({ x: before.x, y: before.y });
  await page.mouse.up();
  // Let go, it goes to where it now belongs.
  await expect.poll(async () => (await box(bar(page))).x).not.toBe(before.x);
});

test('dragging the panel wider moves the bar in with the stage', async ({ page }) => {
  await pick(page, '.button');
  const stage = await box(page.locator('.stage'));
  await panTo(page, screen(page, 0).locator('.button'), { x: stage.x + stage.width - 220, y: 400 });
  const before = await box(bar(page));
  const grabber = middle(await box(page.getByRole('separator', { name: 'Resize the panel' })));
  await page.mouse.move(grabber.x, grabber.y);
  await page.mouse.down();
  await page.mouse.move(grabber.x - 150, grabber.y, { steps: 5 });
  await expect(async () => {
    const [after, narrowed] = [await box(bar(page)), await box(page.locator('.stage'))];
    expect(after.x).toBeLessThan(before.x);
    expect(after.x + after.width).toBeLessThanOrEqual(narrowed.x + narrowed.width);
  }).toPass();
  await page.mouse.up();
  // Widths are remembered in the browser: put back for the flows after.
  await page.getByRole('separator', { name: 'Resize the panel' }).dblclick();
});

/** One screen 200 px tall, so that its page scrolls inside it, and a wheel over it once it's chosen. */
const shortScreen = (page: Page) =>
  page.request.post('/__canvas/api/board/saved', {
    data: {
      version: 2,
      frames: [{ id: 's0', path: '/', device: 'Laptop', x: 0, y: 0, height: 200 }],
      notes: [],
      connectors: [],
    },
  });

const scrollTop = (page: Page) => title(page).evaluate((e) => e.ownerDocument.scrollingElement?.scrollTop ?? 0);

/** A wheel over the screen that scrolls its page and leaves the board where it was, or the flow shows nothing. */
async function scrollPage(page: Page, dy: number) {
  const device = page.locator('.device').first();
  const [screenAt, before] = [await box(device), await scrollTop(page)];
  const at = middle(screenAt);
  await page.mouse.move(at.x, at.y);
  await page.mouse.wheel(0, dy);
  await expect.poll(() => scrollTop(page)).not.toBe(before);
  expect(await box(device)).toEqual(screenAt);
}

/**
 * A scroll of `dy` page px that the bar goes all the way with. It's more than the gap between the two, so that a bar
 * left where it was would lie over the element.
 */
async function followsScroll(page: Page, dy: number) {
  await isAbove(page, title(page));
  const [over, at] = [await box(bar(page)), await box(title(page))];
  await scrollPage(page, dy);
  // As far as the element went, to within the gap: that narrows where the name tag goes under an element near the top.
  const gapOf = (b: { y: number; height: number }, element: { y: number }) => element.y - b.y - b.height;
  const before = gapOf(over, at);
  await expect(async () => {
    const [now, then] = [await box(title(page)), await box(bar(page))];
    expect(at.y - now.y).toBeGreaterThan(before);
    expect(gapOf(then, now)).toBeGreaterThan(9);
    expect(gapOf(then, now)).toBeLessThan(before + 1);
  }).toPass();
}

/**
 * The short screen with its title picked, brought down first so that there's room above it for the bar as it scrolls:
 * a wheel over the board just before one over the screen would be taken for the same gesture, and pan.
 */
async function pickShortTitle(page: Page) {
  await shortScreen(page);
  await open(page);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await wheel(page, -150);
  await screenSettled(page, 0);
  await title(page).click();
  await expect(bar(page)).toBeVisible();
  // The click takes the pause mark off the screen's name, a moment after the bar has come up lifted over the longer
  // name. Waited out: a focus in the bar would hold it up there.
  await expect(async () => {
    const [over, name] = [await box(bar(page)), await box(page.locator('.device-label').first())];
    expect(over.y + over.height).toBeGreaterThan(name.y);
  }).toPass();
}

test('the bar follows its element as the page scrolls, and is gone while it is scrolled out', async ({ page }) => {
  await pickShortTitle(page);
  const start = await box(title(page));
  await followsScroll(page, 28);

  // Partly out: over the part still showing, which starts at the screen's top.
  const screenTop = (await box(page.locator('.device').first())).y;
  await scrollPage(page, (await box(title(page))).y - screenTop + start.height / 2);
  await expect.poll(async () => (await box(title(page))).y).toBeLessThan(screenTop);
  await expect(async () => {
    const over = await box(bar(page));
    expect(over.y + over.height).toBeLessThanOrEqual(screenTop);
  }).toPass();

  await scrollPage(page, 600);
  await expect(bar(page)).toHaveCount(0);
  await scrollPage(page, -900);
  await isAbove(page, title(page));
});

test('the bar goes with a scroll while one of its buttons has the focus', async ({ page }) => {
  await pickShortTitle(page);
  await bar(page).getByRole('button', { name: 'All controls' }).focus();
  await followsScroll(page, 28);
  await expect(bar(page).getByRole('button', { name: 'All controls' })).toBeFocused();
});

test('an open list stays as its element moves by itself, and the bar stays put', async ({ page }) => {
  await pickTitle(page);
  await bar(page)
    .getByRole('button', { name: /^Space/ })
    .click();
  const rows = page.getByRole('dialog', { name: 'Space' });
  const before = await box(bar(page));
  const start = await box(title(page));
  // Through the page's markup, which the inspector hears: an animation nothing said had started could go unwatched.
  await title(page).evaluate((h1) => {
    const style = h1.ownerDocument.createElement('style');
    style.textContent = '@keyframes sway { to { translate: 80px } }';
    h1.ownerDocument.head.append(style);
    h1.style.animation = 'sway 400ms infinite alternate';
  });
  // It does move, or this would show nothing.
  await expect.poll(async () => (await box(title(page))).x).toBeGreaterThan(start.x + 5);
  // Time for many boxes to have been told.
  await page.waitForTimeout(1200);
  await expect(rows).toBeVisible();
  expect(await box(bar(page))).toEqual(before);
});

test('the ask icon goes with a scroll too', async ({ page }) => {
  await shortScreen(page);
  await pickTitle(page);
  await page.getByRole('button', { name: 'Show or hide' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Bar at the element' }).click();
  await page.keyboard.press('Escape');
  // Looked for by its class: with the pointer elsewhere it's there but not seen.
  const icon = page.locator('.ask-icon');
  const before = await box(icon);
  await scrollPage(page, 10);
  await expect.poll(async () => (await box(icon)).y).toBeLessThan(before.y);
});

test('there is no bar in Interact, with the interface hidden or while stepping', async ({ page }) => {
  await pickTitle(page);
  await page.keyboard.press('ControlOrMeta+\\');
  await expect(bar(page)).toHaveCount(0);
  await page.keyboard.press('ControlOrMeta+\\');
  await expect(bar(page)).toBeVisible();
  await page.keyboard.press('p');
  await expect(bar(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await pickTitle(page);
  await page.keyboard.press('i');
  await expect(bar(page)).toHaveCount(0);
});

test('turned off in the menu it stays gone, and the ask icon is back', async ({ page }) => {
  await pickTitle(page);
  await page.getByRole('button', { name: 'Show or hide' }).click();
  const row = page.getByRole('menuitemcheckbox', { name: 'Bar at the element' });
  await expect(row).toHaveAttribute('aria-checked', 'true');
  await row.click();
  await expect(row).toHaveAttribute('aria-checked', 'false');
  await expect(bar(page)).toHaveCount(0);

  await pick(page, 'h1');
  await title(page).hover();
  await expect(askIcon(page)).toBeVisible();
  await expect(bar(page)).toHaveCount(0);
});

test.describe('where Claude cannot run', () => {
  const PORT = 4760;
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${PORT}` });

  test.beforeAll(async () => {
    project = await projectFolder('noclaude-');
    canvas = await startCanvas(PORT, 'http://localhost:5174', project, ['--no-claude']);
  });
  test.afterAll(async () => {
    canvas?.kill();
    await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test('the bar has no Ask', async ({ page }) => {
    const loaded = page.waitForResponse((r) => r.url().endsWith('/__canvas/api/claude'));
    await pickTitle(page);
    await loaded;
    await expect(bar(page).getByRole('button', { name: 'All controls' })).toBeVisible();
    await expect(bar(page).getByRole('button', { name: 'Ask' })).toHaveCount(0);
  });
});

test.describe('with a notice over the board', () => {
  const PORT = 4766;
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${PORT}` });

  // A project in the system's temporary folder is one the board says can be lost.
  test.beforeAll(async () => {
    project = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'canvas-barnotice-')));
    canvas = await startCanvas(PORT, 'http://localhost:5174', project);
  });
  test.afterAll(async () => {
    canvas?.kill();
    await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  test('the notice is over the bar, and can be dismissed', async ({ page }) => {
    await pickTitle(page);
    const notice = page.getByRole('alert').filter({ hasText: 'temporary folder' });
    const dismiss = notice.getByRole('button');
    const at = middle(await box(dismiss));
    // The element comes just under the button, so that the bar above it lies where the button is.
    await panTo(page, title(page), { x: at.x, y: Math.max(116, at.y + 30) });
    const over = await box(bar(page));
    expect(at.y).toBeGreaterThan(over.y);
    expect(at.y).toBeLessThan(over.y + over.height);
    expect(at.x).toBeGreaterThan(over.x);
    expect(at.x).toBeLessThan(over.x + over.width);
    const hit = await dismiss.evaluate((b, p) => b.contains(document.elementFromPoint(p.x, p.y)), at);
    expect(hit).toBe(true);
    await dismiss.click();
    await expect(notice).toHaveCount(0);
  });
});

test.describe('on a last-seen snapshot', () => {
  const SITE_PORT = 5290;
  const PORT = 4763;
  let site: http.Server;
  let canvas: ChildProcess;
  let project: string;
  test.use({ baseURL: `http://localhost:${PORT}` });

  // Before all, not each: the board is cleared before each flow, which needs the canvas up.
  test.beforeAll(async () => {
    project = await projectFolder('barsnap-');
    canvas = await startCanvas(PORT, `http://localhost:${SITE_PORT}`, project);
  });
  test.afterAll(async () => {
    canvas?.kill();
    await fs.rm(project, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });
  test.beforeEach(async () => {
    site = http.createServer((_req, res) => {
      res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>One</title><h1>Saved</h1>');
    });
    await new Promise<void>((resolve) => site.listen(SITE_PORT, '127.0.0.1', resolve));
  });
  test.afterEach(() => stopSite());

  function stopSite() {
    site.closeAllConnections();
    site.close();
  }

  async function saved(page: Page, request: APIRequestContext) {
    test.setTimeout(90_000);
    await page.goto('/__canvas/');
    await expect(title(page)).toHaveText('Saved');
    await page.mouse.move(5, 450);
    const listed = async () => (await (await request.get('/__canvas/api/snapshots')).json()).snapshots.length;
    await expect.poll(listed, { timeout: 60_000 }).toBeGreaterThan(0);
  }

  test('there is no bar over a snapshot that covers what was picked', async ({ page, request }) => {
    test.setTimeout(90_000);
    await saved(page, request);
    await title(page).click();
    await expect(bar(page)).toBeVisible();
    stopSite();
    await expect(page.locator('.device-snapshot').first()).toBeVisible({ timeout: 30_000 });
    await expect(bar(page)).toHaveCount(0);
  });

  test('there is no bar', async ({ page, request }) => {
    test.setTimeout(90_000);
    await saved(page, request);
    stopSite();
    await page.reload();
    const shot = page.locator('.device-snapshot').first();
    await expect(shot).toHaveClass(/is-reading/, { timeout: 30_000 });
    // By the heading's near corner: Playwright places a point in a sandboxed frame without the frame's scale, so
    // the middle of something this wide would be clicked below it.
    await shot
      .locator('iframe')
      .contentFrame()
      .locator('h1')
      .click({ position: { x: 5, y: 5 } });
    await expect(page.locator('.sel-readonly')).toContainText('Last-seen snapshot');
    await expect(bar(page)).toHaveCount(0);
  });
});

/** A project of its own, not in the system's temporary folder, whose notice would lie over the page. */
async function projectFolder(prefix: string): Promise<string> {
  const projects = path.resolve('node_modules/.canvas-e2e');
  await fs.mkdir(projects, { recursive: true });
  const project = await fs.mkdtemp(path.join(projects, prefix));
  await fs.writeFile(path.join(project, 'package.json'), '{}');
  return project;
}

async function startCanvas(port: number, target: string, project: string, extra: string[] = []): Promise<ChildProcess> {
  const args = ['bin/canvas.js', '--target', target, '--project', project, ...extra];
  args.push('--port', String(port), '--app-port', String(port + 1), '--draft-port', String(port + 2));
  const canvas = spawn('node', args, { stdio: 'ignore' });
  const up = () =>
    fetch(`http://localhost:${port}/__canvas/`).then(
      (r) => r.ok,
      () => false,
    );
  await expect.poll(up, { timeout: 20_000 }).toBe(true);
  return canvas;
}

test.describe('on a page with tokens', () => {
  test.use({ baseURL: 'http://localhost:4411' });

  async function pickCard(page: Page) {
    await page.goto('/__canvas/');
    await expect(screen(page, 0).locator('.card-header')).toBeVisible();
    const { Client } = await import('@modelcontextprotocol/sdk/client/index.js');
    const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/sdk/client/streamableHttp.js');
    const client = new Client({ name: 'e2e', version: '1.0.0' });
    await client.connect(new StreamableHTTPClientTransport(new URL('http://localhost:4411/__canvas/mcp')));
    await client.callTool({ name: 'add_screens', arguments: { pages: [{ page: '/fields.html' }] } });
    await client.close();
    await expect(page.locator('.device')).toHaveCount(2);
    await inspectorStarted(page, 1);
    await screenSettled(page, 1);
    await screen(page, 1).locator('.token-card').click();
    await expect(bar(page)).toBeVisible();
  }

  test('a token’s name and an off-scale value show in the bar as in the panel', async ({ page }) => {
    await pickCard(page);
    await bar(page)
      .getByRole('button', { name: /^Colour token,/ })
      .click();
    // The list opens away from the element whose colour it changes.
    const [list, at] = [await box(page.locator('.token-choices')), await box(screen(page, 1).locator('.token-card'))];
    expect(list.y + list.height).toBeLessThanOrEqual(at.y);
    await page
      .locator('.token-choices [role="menuitemradio"]')
      .filter({ has: page.locator('.token-name', { hasText: /^--brand$/ }) })
      .click();
    await expect(bar(page).locator('.color-value')).toHaveText('--brand');
    await expect(right(page).locator('.field.color').filter({ hasText: 'Text' }).locator('.color-value')).toHaveText(
      '--brand',
    );

    const space = bar(page).getByRole('button', { name: /^Space/ });
    await space.click();
    const top = page.getByRole('dialog', { name: 'Space' }).getByRole('textbox', { name: 'Padding top' });
    await expect(top).toHaveAttribute('aria-description', 'from --card-pad');
    await top.fill('13.5');
    await top.press('Enter');
    await expect(screen(page, 1).locator('.token-card')).toHaveCSS('padding-top', '13.5px');
    await expect(space).toHaveClass(/is-off-scale/);
    await expect(right(page).locator('.field[title^="padding-top"]')).toHaveClass(/is-off-scale/);
  });

  test('a side’s value is whole in Space with its token button beside it', async ({ page }) => {
    await pickCard(page);
    await bar(page)
      .getByRole('button', { name: /^Space/ })
      .click();
    const rows = page.getByRole('dialog', { name: 'Space' });
    const inputs = rows.getByRole('textbox');
    await expect(inputs).toHaveCount(8);
    for (const value of ['16', '128', '12.5']) {
      const top = rows.getByRole('textbox', { name: 'Padding top' });
      await top.fill(value);
      await top.press('Enter');
      await expect(top).toHaveValue(value);
      await expect(rows.getByRole('button', { name: 'Padding top token' })).toBeVisible();
      const clipped = await top.evaluate((el: HTMLInputElement) => el.scrollWidth - el.clientWidth);
      expect(clipped, `${value} is cut by this many px`).toBeLessThanOrEqual(0);
    }
  });
});

test('an open comment card is over the bar', async ({ page }) => {
  await open(page);
  await clearComments(page);
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  await page.keyboard.press('c');
  await title(page).click();
  await page.getByRole('textbox', { name: 'Comment' }).fill('Too big');
  await page.keyboard.press('ControlOrMeta+Enter');
  const card = page.getByRole('region', { name: 'Comment', exact: true });
  await card.getByRole('textbox', { name: 'Respond' }).press('Escape');
  await page.keyboard.press('v');
  // Clear of the pin, which is where the comment was left: the middle of the title.
  await title(page).click({ position: { x: 20, y: 10 } });
  await expect(bar(page)).toBeVisible();
  await page.locator('.comment-pin[data-thread]').click();
  await expect(card).toBeVisible();
  const [one, two] = [await box(card), await box(bar(page))];
  const x = (Math.max(one.x, two.x) + Math.min(one.x + one.width, two.x + two.width)) / 2;
  const y = (Math.max(one.y, two.y) + Math.min(one.y + one.height, two.y + two.height)) / 2;
  // The two do overlap, or this would show nothing.
  expect(x).toBeGreaterThan(Math.max(one.x, two.x));
  expect(y).toBeGreaterThan(Math.max(one.y, two.y));
  expect(
    await page.evaluate(([px, py]) => !!document.elementFromPoint(px, py)?.closest('.comment-float'), [x, y]),
  ).toBe(true);
  await clearComments(page);
});
