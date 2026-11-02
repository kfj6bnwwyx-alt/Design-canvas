import { expect, test } from '@playwright/test';

// A canvas whose app isn't running, in front of fixtures/dev-script.
test.use({ baseURL: 'http://localhost:4412' });

test('an app that is not running can be started from the canvas, and its screens load by themselves', async ({
  page,
  request,
}) => {
  // A dev server from an earlier run stops itself soon after starting.
  await expect
    .poll(async () => (await (await request.get('/__canvas/api/app')).json()).up, { timeout: 15_000 })
    .toBe(false);

  await page.goto('/__canvas/');
  const notice = page.locator('.app-down');
  await expect(notice).toContainText("isn't running");
  const screen = page.locator('.device iframe').first().contentFrame();
  await expect(screen.locator('h1')).toContainText("Canvas can't reach");

  await notice.getByRole('button', { name: 'Run npm run dev in dev-script' }).click();
  await expect(screen.locator('h1')).toHaveText('Started by the canvas', { timeout: 10_000 });
  await expect(notice).toBeHidden();
});
