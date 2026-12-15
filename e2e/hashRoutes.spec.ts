import { expect, type Page, test } from '@playwright/test';
import { HEAR_WITHIN_MS } from '../src/shell/frameHearing.ts';
import { clearBoardBeforeEach, inspectorStarted, open, screen, screenSettled } from './helpers.ts';

clearBoardBeforeEach();

// A hash-routed app (fixtures/vite-react/hashroute.html): a change of route is a `hashchange` in the same document, so
// sending a screen to another route loads nothing and no page says hello; Reload on a route loads nothing either.

const path = (page: Page) => page.getByRole('combobox', { name: 'Page path' });
const deviceHeight = (page: Page) => page.locator('.device').evaluate((el) => el.getBoundingClientRect().height);

async function showRoute(page: Page, to: string) {
  await path(page).fill(to);
  await path(page).press('Enter');
}

test('a screen sent to another hash route follows it and goes on being heard', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').click();
  await showRoute(page, '/hashroute.html');
  await expect(screen(page, 0).locator('.route-title')).toHaveText('Home');
  await inspectorStarted(page, 0);
  await screenSettled(page, 0);
  const short = await deviceHeight(page);
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      (window as unknown as { kept: number }).kept = 1;
    });

  await showRoute(page, '/hashroute.html#/orders');
  await expect(screen(page, 0).locator('.route-title')).toHaveText('Orders');
  // The same document (nothing loaded), whose height the screen follows and whose elements are picked.
  expect(
    await screen(page, 0)
      .locator('body')
      .evaluate(() => (window as unknown as { kept?: number }).kept),
  ).toBe(1);
  await expect.poll(() => deviceHeight(page)).toBeGreaterThan(short * 3);
  // A browser fires the iframe's load event for a move of the hash, and no hello follows: the screen must not be taken
  // for one whose page never answered (frameHearing.ts), which would take the pointer from it a moment later.
  await page.waitForTimeout(HEAR_WITHIN_MS + 500);
  await expect(page.locator('.device iframe')).not.toHaveClass(/is-unheard/);
  await page.getByRole('radio', { name: 'Inspect' }).click();
  await screen(page, 0).locator('.route-title').click();
  await expect(page.locator('.sel-name')).toHaveText('h1.route-title');
});

test('Reload on a hash route loads the page again', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').click();
  await showRoute(page, '/hashroute.html#/orders');
  await expect(screen(page, 0).locator('.route-title')).toHaveText('Orders');
  await inspectorStarted(page, 0);
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      (window as unknown as { kept: number }).kept = 1;
    });

  await page.getByRole('button', { name: 'Reload' }).click();
  await expect
    .poll(() =>
      screen(page, 0)
        .locator('body')
        .evaluate(() => (window as unknown as { kept?: number }).kept ?? 0),
    )
    .toBe(0);
  await expect(screen(page, 0).locator('.route-title')).toHaveText('Orders');
  await expect(path(page)).toHaveValue('/hashroute.html#/orders');
});
