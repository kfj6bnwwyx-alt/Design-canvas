import { expect, test } from '@playwright/test';

// The canvas in front of fixtures/bootstrap-html, whose theme.scss sets variables the page has no custom property for.
test.use({ baseURL: 'http://localhost:4418' });

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
});

test('the Tokens panel lists the project’s Sass variables to be read only, under a heading of their own', async ({
  page,
}) => {
  await page.goto('/__canvas/');
  const values = page.locator('.tokens .file-values');
  await expect(values.locator('summary')).toContainText('In the project’s files');
  await expect(values.locator('li').filter({ hasText: '$border-radius-lg' })).toContainText('0.75rem');
  await expect(values.locator('input, button')).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search tokens' }).fill('theme-colors');
  await expect(values.locator('li')).toHaveCount(1);
});
