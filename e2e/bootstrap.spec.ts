import { expect, type Page, test } from '@playwright/test';

// The canvas in front of fixtures/bootstrap-html, which detection reads as a Bootstrap 5 project.
test.use({ baseURL: 'http://localhost:4418' });

const screen = (page: Page) => page.locator('.device iframe').first().contentFrame();

// The board is saved in the project, not per browser, so each test starts by clearing it.
test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
});

const change = (page: Page, prop: string) =>
  page.locator('.changes li').filter({ has: page.locator('.prop', { hasText: new RegExp(`^${prop}`) }) });

test('a colour’s alpha is written as Bootstrap’s opacity class when it is one of its steps, and raw CSS when not', async ({
  page,
}) => {
  await page.goto('/__canvas/');
  const header = screen(page).locator('.card-header');
  await expect(header).toBeVisible();
  await header.click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const alpha = page.locator('.field[title^="color"] input[aria-label="color alpha"]');
  await expect(alpha).toHaveValue('100%');

  // 50% is a step of `text-opacity-*`: the class swaps beside the colour's.
  await alpha.fill('50');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgba(13, 110, 253, 0.5)');
  await expect(change(page, 'color')).toHaveText(/text-primary text-opacity-50$/);

  // 37% isn't one: the colour goes as CSS, as any colour off the theme does.
  await alpha.fill('37');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgba(13, 110, 253, 0.37)');
  await expect(change(page, 'color')).toHaveText(/rgba\(13, 110, 253, 0\.37\)$/);

  // Opaque again is the colour the page began with: the change is gone.
  await alpha.fill('100');
  await alpha.press('Enter');
  await expect(header).toHaveCSS('color', 'rgb(13, 110, 253)');
  await expect(change(page, 'color')).toHaveCount(0);
});
