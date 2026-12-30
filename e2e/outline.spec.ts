import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open, openOutline } from './helpers.ts';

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

const panel = (page: Page) => page.locator('aside.panel');
const tab = (page: Page, name: string) => panel(page).getByRole('tab', { name, exact: true });
const field = (page: Page) => page.getByRole('searchbox', { name: 'Filter the board' });
const selectedNote = (page: Page) => page.locator('.note.is-selected');

/** The thing's box is on the board, which has nothing floating over it. */
async function isOnBoard(page: Page, selector: string) {
  const stage = await page.locator('.stage').boundingBox();
  const box = await page.locator(selector).boundingBox();
  if (!stage || !box) return false;
  return (
    box.x >= stage.x - 2 &&
    box.x + box.width <= stage.x + stage.width + 2 &&
    box.y + box.height > stage.y &&
    box.y < stage.y + stage.height
  );
}

test('is not shown until asked for, lists the board in order, and filters it', async ({ page }) => {
  await arrange(page);
  await expect(panel(page).getByRole('listbox')).toHaveCount(0);
  await openOutline(page);

  await expect(tab(page, 'Board')).toHaveAttribute('aria-selected', 'true');
  await expect(field(page)).toBeFocused();
  const options = panel(page).getByRole('option');
  await expect(options).toHaveCount(3);
  await expect(options.nth(0)).toHaveAccessibleName(/^Screen, Laptop/);
  await expect(options.nth(2)).toHaveAccessibleName(/^Note, Outline me/);

  await page.keyboard.type('outline');
  await expect(options).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type('zzz');
  await expect(panel(page).getByText('Nothing matches').first()).toBeVisible();
  await expect(options).toHaveCount(0);
});

test('picking an entry selects it and brings it into view, and the list stays', async ({ page }) => {
  await arrange(page);
  await openOutline(page);
  await field(page).fill('outline me');
  const option = page.getByRole('option', { name: /Note, Outline me/ });
  await option.click();

  await expect(option).toHaveAttribute('aria-selected', 'true');
  await expect(selectedNote(page)).toHaveCount(1);
  await expect.poll(() => isOnBoard(page, '.note')).toBe(true);
  await expect(tab(page, 'Board')).toHaveAttribute('aria-selected', 'true');

  // A screen too, and the one picked last is the one marked.
  await field(page).fill('');
  await page
    .getByRole('option', { name: /^Screen/ })
    .first()
    .click();
  await expect(page.locator('.device.is-selected')).toHaveCount(1);
  const marked = panel(page).getByRole('option', { selected: true });
  await expect(marked).toHaveCount(1);
  await expect(marked).toHaveAccessibleName(/^Screen/);
});

test('the keyboard: arrows move, Enter picks, Escape goes back to the controls', async ({ page }) => {
  await arrange(page);
  await openOutline(page);

  await page.keyboard.press('ArrowDown');
  const list = page.getByRole('listbox');
  await expect(list).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(selectedNote(page)).toHaveCount(1);

  // The list is a single tab stop: Tab leaves it, rather than stepping through the options.
  await page.keyboard.press('Tab');
  await expect(list).not.toBeFocused();
  await expect(panel(page).locator('[role="option"]:focus')).toHaveCount(0);

  // Escape leaves the list and not the selection, with the focus on the tab it went to, where ⌫ is kept.
  await list.focus();
  await page.keyboard.press('Escape');
  await expect(tab(page, 'Controls')).toBeFocused();
  await expect(selectedNote(page)).toHaveCount(1);
  await page.keyboard.press('Backspace');
  await expect(page.locator('.note')).toHaveCount(1);

  // Typing in the list goes to the filter, not to the tool shortcuts.
  await openOutline(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('v');
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('v');
});

test('a press on the board takes the focus from the filter, so the board keys work again', async ({ page }) => {
  await open(page);
  await openOutline(page);
  await expect(field(page)).toBeFocused();

  // Empty board: the right side of the stage, under the Comments button, where nothing is.
  const stage = await page.locator('main.stage').boundingBox();
  if (!stage) throw new Error('no stage');
  await page.mouse.click(stage.x + stage.width - 30, stage.y + 80);
  await expect(field(page)).not.toBeFocused();
  await page.keyboard.press('n');
  await expect(page.locator('.note')).toHaveCount(1);
  await expect(field(page)).toHaveValue('');
  await page.keyboard.press('Escape');

  // A screen's label does the same, and ⌘D (a copy) is the board's too.
  await field(page).focus();
  await page.locator('.device-label').first().click();
  // A click on a screen shows its controls, and the filter is gone with the list.
  await expect(tab(page, 'Controls')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ControlOrMeta+d');
  await expect(page.locator('.device')).toHaveCount(2);
});

test('a press inside a screen takes the focus from the filter too', async ({ page }) => {
  await open(page);
  await openOutline(page);
  await field(page).fill('zz');
  await expect(field(page)).toBeFocused();

  // The page is in an iframe: the press never reaches the board's own handler.
  const frame = await page.locator('.device iframe').first().boundingBox();
  if (!frame) throw new Error('no screen');
  await page.mouse.move(frame.x + frame.width / 2 - 40, frame.y + 40, { steps: 4 });
  await page.mouse.click(frame.x + frame.width / 2, frame.y + 80);
  // What was picked shows its controls, and a letter is the board's again.
  await expect(tab(page, 'Controls')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('n');
  await expect(page.locator('.note')).toHaveCount(1);
});

test('O shows the list, and Esc then O shows it again, unfiltered', async ({ page }) => {
  await arrange(page);
  await openOutline(page);
  await field(page).fill('zz');
  await page.keyboard.press('Escape');
  await expect(tab(page, 'Controls')).toHaveAttribute('aria-selected', 'true');
  await openOutline(page);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('');
});
