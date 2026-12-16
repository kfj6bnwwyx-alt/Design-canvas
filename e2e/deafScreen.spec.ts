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
