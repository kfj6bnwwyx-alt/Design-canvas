import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open, screen, view } from './helpers.ts';

clearBoardBeforeEach();

declare global {
  interface Window {
    __navigation?: string;
  }
}

const body = (page: Page) => screen(page, 0).locator('body');

/** Post from inside the page, as a script of its own could, with the canvas's channel on it. */
const forge = (page: Page, message: Record<string, unknown>) =>
  body(page).evaluate((_, msg) => window.parent.postMessage({ channel: 'canvas', ...msg }, '*'), message);

test("a page's script can't navigate the canvas away", async ({ page }) => {
  await open(page);
  const canvas = page.url();
  await body(page).evaluate(() => {
    document.addEventListener('click', () => {
      try {
        // biome-ignore lint/style/noNonNullAssertion: the page is framed, so it has a top
        window.top!.location.href = 'http://localhost:4420/elsewhere';
        window.__navigation = 'went';
      } catch (err) {
        window.__navigation = `refused: ${(err as Error).name}`;
      }
    });
  });

  // In Interact mode the page gets the click, and with it the user activation that lets a frame navigate the top.
  await page.keyboard.press('i');
  await screen(page, 0).locator('.card-header').click();

  await expect.poll(() => body(page).evaluate(() => window.__navigation)).toMatch(/^refused/);
  expect(page.url()).toBe(canvas);
  await expect(page.locator('.stage')).toBeVisible();
});

test('the page still runs as itself: storage, and the shell sending it elsewhere', async ({ page }) => {
  await open(page);
  // Same-origin storage is what `allow-same-origin` is there for.
  const stored = await body(page).evaluate(() => {
    localStorage.setItem('canvas-e2e', 'kept');
    return localStorage.getItem('canvas-e2e');
  });
  expect(stored).toBe('kept');

  // The shell moving the frame is the shell's doing, and the sandbox doesn't stand in its way.
  await page.locator('.device-label').click();
  const path = page.getByRole('textbox', { name: 'Page path' });
  await path.fill('/?moved=1');
  await path.press('Enter');
  await expect.poll(() => body(page).evaluate(() => location.search)).toBe('?moved=1');
  await expect(screen(page, 0).locator('.card-header')).toBeVisible();
});

test("a forged message is dropped, and doesn't take the board down", async ({ page }) => {
  await open(page);
  const before = await view(page);

  await forge(page, { type: 'selected' });
  await forge(page, { type: 'selected', element: {} });
  await forge(page, { type: 'selected', element: { id: 'x', tag: 'div', styles: null, rect: 'nope' } });
  await forge(page, { type: 'ready', url: 'not a url', title: 7 });
  await forge(page, { type: 'nonsense' });
  // Messages are handled in order, so once this valid one has moved the board the others have been seen.
  await forge(page, { type: 'pan-by', dx: 25, dy: 25 });
  await expect.poll(() => view(page)).not.toBe(before);

  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.locator('.placeholder')).toContainText('Nothing selected');

  // And the canvas carries on working.
  await screen(page, 0).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
});
