import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open } from './helpers.ts';

clearBoardBeforeEach();

/** A board of two screens and a note, set a long way apart by zooming to 100% afterwards. */
async function arrange(page: Page) {
  await open(page);
  await page.keyboard.press('n');
  await page.keyboard.type('Outline me');
  await page.keyboard.press('Escape');
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await page.keyboard.press('Shift+Digit0');
}

/** The thing's box is on the board, and clear of the outline floating over its left edge. */
async function isBesideOutline(page: Page, selector: string) {
  const stage = await page.locator('.stage').boundingBox();
  const panel = await page.locator('.outline').boundingBox();
  const box = await page.locator(selector).boundingBox();
  if (!stage || !panel || !box) throw new Error('not on screen');
  expect(box.x).toBeGreaterThanOrEqual(panel.x + panel.width - 2);
  expect(box.x + box.width).toBeLessThanOrEqual(stage.x + stage.width + 2);
  expect(box.y + box.height).toBeGreaterThan(stage.y);
  expect(box.y).toBeLessThan(stage.y + stage.height);
}

test('is closed until asked for, lists the board in order, and filters it', async ({ page }) => {
  await arrange(page);
  await expect(page.locator('.outline')).toHaveCount(0);
  const toggle = page.getByRole('button', { name: 'Outline', exact: true });
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await toggle.click();

  const outline = page.getByRole('region', { name: 'Outline' });
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('searchbox', { name: 'Filter the outline' })).toBeFocused();
  const options = outline.getByRole('option');
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toHaveAccessibleName(/^Screen, Laptop/);
  await expect(options.nth(2)).toHaveAccessibleName(/^Note, Outline me/);

  await page.keyboard.type('outline');
  await expect(options).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('zzz');
  await expect(outline.getByText('Nothing matches').first()).toBeVisible();
  await expect(options).toHaveCount(0);
});

test('picking an entry selects it and brings it into view beside the panel', async ({ page }) => {
  await arrange(page);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Filter the outline' }).fill('outline me');
  const option = page.getByRole('option', { name: /Note, Outline me/ });
  await option.click();

  await expect(option).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.sel-name')).toHaveText('Note');
  await expect
    .poll(() =>
      isBesideOutline(page, '.note').then(
        () => true,
        () => false,
      ),
    )
    .toBe(true);

  // A screen too, and the one picked last is the one marked.
  await page.getByRole('searchbox', { name: 'Filter the outline' }).fill('');
  await page
    .getByRole('option', { name: /^Screen/ })
    .first()
    .click();
  await expect(page.locator('.device.is-selected')).toHaveCount(1);
  const marked = page.getByRole('region', { name: 'Outline' }).getByRole('option', { selected: true });
  await expect(marked).toHaveCount(1);
  await expect(marked).toHaveAccessibleName(/^Screen/);
});

test('the keyboard: arrows move, Enter picks, Escape closes and returns focus to the button', async ({ page }) => {
  await arrange(page);
  const toggle = page.getByRole('button', { name: 'Outline', exact: true });
  await toggle.click();
  const field = page.getByRole('searchbox', { name: 'Filter the outline' });
  await expect(field).toBeFocused();

  await page.keyboard.press('ArrowDown');
  const list = page.getByRole('listbox');
  await expect(list).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('.sel-name')).toHaveText('Note');

  // The list is a single tab stop: Tab leaves the panel, rather than stepping through the options.
  await page.keyboard.press('Tab');
  await expect(page.locator('.outline :focus')).toHaveCount(0);

  // Escape closes the panel and not the selection, and puts focus back where it was opened from.
  await list.focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('.outline')).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await expect(page.locator('.sel-name')).toHaveText('Note');

  // Typing in the list goes to the filter, not to the tool shortcuts.
  await toggle.click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('v');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('v');
});

/** Whether two boxes on the screen cover each other. */
const covers = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

test('a press on the board takes the focus from the outline filter, so the board keys work again', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const filter = page.getByRole('searchbox', { name: 'Filter the outline' });
  await expect(filter).toBeFocused();

  // Empty board: the top right corner of the stage, where nothing is.
  const stage = await page.locator('main.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  await page.mouse.click(stage.x + stage.width - 30, stage.y + 30);
  await expect(filter).not.toBeFocused();
  await page.keyboard.press('n');
  await expect(page.locator('.note')).toHaveCount(1);
  await expect(filter).toHaveValue('');
  await page.keyboard.press('Escape');

  // A screen's label does the same, and ⌘D (a copy) is the board's too.
  await filter.focus();
  await page.locator('.device-label').first().click();
  await expect(filter).not.toBeFocused();
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(filter).toHaveValue('');
});

test('a press inside a screen takes the focus from the outline filter too, so N adds a note', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const filter = page.getByRole('searchbox', { name: 'Filter the outline' });
  await filter.fill('zz');
  await expect(filter).toBeFocused();

  // The page is in an iframe: the press never reaches the board's own handler.
  const frame = await page.locator('.device iframe').first().boundingBox();
  if (!frame) throw new Error('no screen');
  await page.mouse.move(frame.x + frame.width / 2 - 40, frame.y + 40, { steps: 4 });
  await page.mouse.click(frame.x + frame.width / 2, frame.y + 80);
  await expect(filter).not.toBeFocused();
  await page.keyboard.press('n');
  await expect(page.locator('.note')).toHaveCount(1);
  await expect(filter).toHaveValue('zz');
});

test('what is added while the outline is open is brought into view clear of it', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const stage = await page.locator('main.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  await page.mouse.click(stage.x + stage.width - 30, stage.y + 30);
  const outline = async () => {
    const box = await page.locator('.outline').boundingBox();
    if (!box) throw new Error('no outline');
    return box;
  };
  const clearOfOutline = (selector: string, i: number) =>
    expect
      .poll(async () => {
        const box = await page.locator(selector).nth(i).boundingBox();
        const now = await page.locator('main.stage').boundingBox();
        if (!box || !now) return false;
        const inStage =
          box.x + box.width <= now.x + now.width + 2 &&
          box.y >= now.y - 2 &&
          box.y + box.height <= now.y + now.height + 2;
        return inStage && !covers(box, await outline());
      })
      .toBe(true);

  // The screen at its page's height, which puts its bottom edge where a note is wanted: the harder case, every run.
  await expect.poll(async () => (await page.locator('.device').first().boundingBox())?.height).toBeLessThan(450);

  // Notes made one after another, each to the nearest spot in sight: none comes up under the outline.
  for (let i = 0; i < 6; i++) {
    await page.keyboard.press('n');
    await expect(page.locator('.note')).toHaveCount(i + 1);
    await clearOfOutline('.note', i);
    await page.keyboard.press('Escape');
  }
  // A new screen, and the one after it.
  await page.locator('.device-label').first().click();
  for (let i = 0; i < 2; i++) {
    await page.keyboard.press('f');
    await expect(page.locator('.device')).toHaveCount(i + 2);
    await clearOfOutline('.device.is-selected', 0);
  }
});

test('O opens the outline, and Esc then O opens it again', async ({ page }) => {
  await arrange(page);
  const toggle = page.getByRole('button', { name: 'Outline', exact: true });
  await page.keyboard.press('o');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('searchbox', { name: 'Filter the outline' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('o');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
});

test('opening it moves the board clear of it, once, and a pan after that is left alone', async ({ page }) => {
  await arrange(page);
  const stage = (await page.locator('.stage').boundingBox()) as { x: number };
  const first = page.locator('.device').first();
  const left = async () => ((await first.boundingBox()) as { x: number }).x - stage.x;

  // Panned so the first screen's left edge sits under where the panel will be.
  await page.mouse.move(700, 450);
  // The wheel pans by a fraction of what it's given, so it's brought there in steps.
  for (let step = 0; step < 8 && Math.abs((await left()) - 100) > 30; step++)
    await page.mouse.wheel((await left()) - 100, 0);
  expect(await left()).toBeGreaterThan(50);
  expect(await left()).toBeLessThan(150);

  await page.getByRole('button', { name: 'Outline', exact: true }).click();
  const panel = (await page.locator('.outline').boundingBox()) as { x: number; width: number };
  await expect.poll(async () => (await left()) + stage.x).toBeGreaterThanOrEqual(panel.x + panel.width - 2);

  // The person's own pan afterwards isn't taken back.
  const settled = await left();
  await page.mouse.move(700, 450);
  await page.mouse.wheel(120, 0);
  await expect.poll(left).toBeLessThan(settled - 60);
});
