import { expect, type Page, test } from '@playwright/test';
import { inspectorStarted } from './helpers.ts';

// The canvas in front of fixtures/tailwind-html.
test.use({ baseURL: 'http://localhost:4411' });

const screen = (page: Page) => page.locator('.device iframe').first().contentFrame();

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
});

test('an edit whose element can’t be found offers likely matches, and the one picked takes it', async ({ page }) => {
  // The page is given ten seconds to draw the element before the edit is said to have lost it.
  test.slow();
  await page.goto('/__canvas/');
  await expect(screen(page).locator('.card-header')).toBeVisible();
  await inspectorStarted(page, 0);
  await screen(page)
    .locator('body')
    .evaluate(() => location.assign('/lost.html'));
  const first = screen(page).locator('main button').first();
  await expect(first).toHaveText('Save changes');
  await inspectorStarted(page, 0);
  await first.click();
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  await top.press('ArrowUp');
  await expect(first).not.toHaveCSS('padding-top', '8px');
  const changed = await first.evaluate((el) => getComputedStyle(el).paddingTop);

  await screen(page)
    .locator('body')
    .evaluate(() => {
      localStorage.setItem('lost', '1');
      location.reload();
    });
  await expect(first).toHaveText('Save all changes');
  const row = page.locator('.edits .edit-list li').first();
  await expect(row.locator('.edit-detached')).toBeVisible({ timeout: 20_000 });
  await expect(first).toHaveCSS('padding-top', '8px');

  await row.getByRole('button', { name: 'Show likely matches' }).click();
  const matches = row.locator('.edit-matches button');
  await expect(matches.first()).toContainText('Save all changes');
  // Nothing is chosen until one is picked.
  await expect(first).toHaveCSS('padding-top', '8px');
  await matches.first().click();
  await expect(first).toHaveCSS('padding-top', changed);
  await expect(row.locator('.edit-detached')).toBeHidden();
  await expect(row.locator('.edit-name')).toContainText('Save all changes');
  await expect(screen(page).locator('main button').nth(1)).toHaveCSS('padding-top', '8px');
});
