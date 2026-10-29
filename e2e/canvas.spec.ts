import { expect, type Page, test } from '@playwright/test';

/** The page inside screen `i` (0-based). */
const screen = (page: Page, i: number) => page.locator('.device iframe').nth(i).contentFrame();

async function open(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
}

/** Select the card header in screen `i` and bump its font size by 10px. */
async function bumpHeaderFont(page: Page, i = 0) {
  await screen(page, i).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const size = page.locator('.field[title="font-size"] input');
  await size.click();
  await size.press('Shift+ArrowUp');
}

test('selects an element and live-tweaks it without touching app state', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page);
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.changes li').first()).toHaveText(/font-size\s*14px\s*24px/);

  // In Inspect mode a click selects; the app never sees it.
  await screen(page, 0).locator('.button').click();
  await expect(screen(page, 0).locator('.button')).toHaveText('Clicked 0 times');
});

test('mirrors a preview into every screen showing the same page', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  await bumpHeaderFont(page, 0);
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');
});

test('replays edits when a screen reloads', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  await bumpHeaderFont(page, 0);

  await page.locator('.device-label').nth(1).click();
  await page.getByRole('button', { name: 'Reload' }).click();
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');

  // Discarding the edit clears every screen.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '14px');
});

test('keeps the board layout across reloads', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await page.keyboard.press('s');
  await page.keyboard.type('Check spacing');
  await page.keyboard.press('Escape');
  await expect(page.locator('.sticky')).toHaveText('Check spacing');

  await page.reload();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.sticky')).toHaveText('Check spacing');
});

test('loads a damaged saved board, keeping what is valid', async ({ page }) => {
  await page.addInitScript(() => {
    const board = {
      frames: [
        { id: 'f_ok', path: '/', device: 'Mobile', x: 0, y: 0 },
        { id: 'f_far', path: '/', device: 'Mobile', x: 1e300, y: 0 },
      ],
      stickies: [{ id: 's_ok', x: 500, y: 0, text: 'Still here', color: 'nope' }],
    };
    localStorage.setItem('canvas:board:http://localhost:5174/', JSON.stringify(board));
  });
  await open(page);
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(page.locator('.sticky')).toHaveText('Still here');
});
