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

test.describe('a dev script that comes up on another port', () => {
  // A canvas pointed at 5178, in front of fixtures/dev-script-moved, which serves on 5179.
  test.use({ baseURL: 'http://localhost:4483' });

  test('the canvas shows the app from the port it says, and says so', async ({ page, request }) => {
    await expect
      .poll(async () => (await (await request.get('/__canvas/api/app')).json()).up, { timeout: 20_000 })
      .toBe(false);

    await page.goto('/__canvas/');
    const notice = page.locator('.app-down');
    const screen = page.locator('.device iframe').first().contentFrame();
    await notice.getByRole('button', { name: 'Run npm run dev in dev-script-moved' }).click();

    // The canvas waits a few seconds for the target's own port before following.
    await expect(screen.locator('h1')).toHaveText('Came up on another port', { timeout: 15_000 });
    await expect(notice).toContainText('Your app came up on port 5179, not 5178');
    await expect(notice).toContainText('--target http://localhost:5179/');
    // The target keeps its name: the board, and what Claude is told, still say 5178.
    const config = await (await request.get('/__canvas/api/config')).json();
    expect(config.target).toBe('http://localhost:5178/');

    await notice.getByRole('button', { name: 'OK' }).click();
    await expect(notice).toBeHidden();
    // Closed stays closed for this move, after a reload too.
    const polled = page.waitForResponse((res) => res.url().endsWith('/__canvas/api/app'));
    await page.reload();
    await polled;
    await expect(screen.locator('h1')).toHaveText('Came up on another port');
    await expect(notice).toBeHidden();
  });
});
