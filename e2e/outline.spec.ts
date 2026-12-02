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
