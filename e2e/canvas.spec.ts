import { expect, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, open, screen } from './helpers.ts';

clearBoardBeforeEach();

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

test('shows the detected framework in the board title', async ({ page }) => {
  await open(page);
  // The fixture's own package.json: React, no CSS framework.
  await expect(page.locator('.board-title')).toHaveText(/localhost:5174 · React$/);
});

test('copies the selection’s name, by click and with ⇧C', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  const name = page.locator('.copy-name');
  await expect(name).toContainText('Recent orders · / · Laptop');
  await name.click();
  await expect(name).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('Recent orders · / · Laptop');

  // A screen's name, copied with the shortcut.
  await page.locator('.device-label').first().click();
  await page.evaluate(() => navigator.clipboard.writeText(''));
  await page.keyboard.press('Shift+C');
  await expect(page.locator('.copy-name')).toContainText('Copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/ · \/ · Laptop$/);
});

test("the app can't reach the canvas: its window, storage and API are another origin", async ({ page }) => {
  await open(page);
  const reach = await screen(page, 0)
    .locator('body')
    .evaluate(async () => {
      let parentReadable = true;
      try {
        void window.parent.location.href;
      } catch {
        parentReadable = false;
      }
      const shell = `${location.protocol}//${location.hostname}:4410`;
      const post = await fetch(`${shell}/__canvas/api/comments`, {
        method: 'POST',
        headers: { 'content-type': 'text/plain' },
        body: JSON.stringify({ anchor: { kind: 'canvas', x: 0, y: 0 }, body: 'Planted' }),
      }).then(
        (r) => r.status,
        () => 'blocked',
      );
      return { parentReadable, post, origin: location.origin };
    });
  expect(reach.origin).toBe('http://localhost:4420');
  expect(reach.parentReadable).toBe(false);
  expect(reach.post).not.toBe(200);
  const { threads } = await page.request.get('/__canvas/api/comments').then((r) => r.json());
  expect(threads.some((t: { messages: { body: string }[] }) => t.messages[0].body === 'Planted')).toBe(false);
});
