import { expect, test } from '@playwright/test';
import { clearBoardBeforeEach, inspectorStarted, open, screen } from './helpers.ts';

clearBoardBeforeEach();

// A screen whose page goes somewhere with no inspector (a text file) is dimmer and takes no pointer; its name bar
// says so in words and offers Reload, which loads the screen's page again.

test('a screen whose page stops answering says so on its name bar, and Reload brings it back', async ({ page }) => {
  await page.route('http://localhost:4420/plain.txt', (route) =>
    route.fulfill({ status: 200, contentType: 'text/plain', body: 'not a page\n'.repeat(50) }),
  );
  await open(page);
  await inspectorStarted(page, 0);
  const mark = page.locator('.device-label .device-deaf');
  // A page that answers says nothing.
  await expect(mark).toHaveCount(0);
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      location.href = '/plain.txt';
    });
  await expect(screen(page, 0).locator('body')).toContainText('not a page');
  await expect(mark).toContainText('Page not answering');
  await expect(page.locator('.device iframe').first()).toHaveClass(/is-unheard/);
  await mark.getByRole('button', { name: 'Reload' }).click();
  await inspectorStarted(page, 0);
  await expect(page.locator('.device iframe').first()).not.toHaveClass(/is-unheard/);
  await expect(mark).toHaveCount(0);
});

test('Use anyway lets the pointer through to a page that stopped answering, until its next load', async ({ page }) => {
  await page.route('http://localhost:4420/bare.html', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><button style="position:fixed;inset:0;width:100%" onclick="this.textContent=\'Pressed\'">Press</button>',
    }),
  );
  await open(page);
  await inspectorStarted(page, 0);
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      location.href = '/bare.html';
    });
  const mark = page.locator('.device-label .device-deaf');
  const frame = page.locator('.device iframe').first();
  const button = screen(page, 0).locator('button');
  await expect(mark).toContainText('Page not answering');
  await expect(button).toHaveText('Press');
  // The board takes the click: the page doesn't get it.
  const box = (await frame.boundingBox()) as { x: number; y: number; width: number; height: number };
  const spot = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.click(spot.x, spot.y);
  await expect(button).toHaveText('Press');
  const use = mark.getByRole('button', { name: 'Use anyway' });
  await expect(use).toHaveAttribute('aria-pressed', 'false');
  await use.click();
  await expect(use).toHaveAttribute('aria-pressed', 'true');
  await expect(frame).not.toHaveClass(/is-unheard/);
  await page.mouse.click(spot.x, spot.y);
  await expect(button).toHaveText('Pressed');
  // The next load starts held back again.
  await mark.getByRole('button', { name: 'Reload' }).click();
  await inspectorStarted(page, 0);
  await screen(page, 0)
    .locator('body')
    .evaluate(() => {
      location.href = '/bare.html';
    });
  await expect(mark).toContainText('Page not answering');
  await expect(frame).toHaveClass(/is-unheard/);
  await expect(mark.getByRole('button', { name: 'Use anyway' })).toHaveAttribute('aria-pressed', 'false');
});
