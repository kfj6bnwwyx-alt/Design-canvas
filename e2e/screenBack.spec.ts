import { clearBoardBeforeEach, inspectorStarted, middle, screen } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

clearBoardBeforeEach();

// A screen deleted and brought back by undo is a new one: nothing its old page had said shows on it (screenLife.ts).

const secondLabel = (page: Page) => page.locator('.device-label').nth(1);

/** A board of two screens, the second on `path`. */
async function openWith(page: Page, path: string) {
  const frames = [
    { id: 'f_one', path: '/tall.html', device: 'Mobile', x: 0, y: 0 },
    { id: 'f_two', path, device: 'Mobile', x: 600, y: 0 },
  ];
  await page.request.post('/__canvas/api/board/saved', { data: { version: 2, frames, notes: [], connectors: [] } });
  await page.goto('/__canvas/');
  await expect(page.locator('.device')).toHaveCount(2);
  await inspectorStarted(page, 1);
}

/** Deletes the second screen and undoes it, and says which marks its name bar had in each state drawn since. */
async function deleteAndUndo(page: Page): Promise<string[]> {
  await secondLabel(page).click({ position: { x: 8, y: 6 } });
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(1);
  // The old marks would show only until the new page is there, so every state drawn is noted, not just the last.
  await page.evaluate(() => {
    const drawn: string[] = [];
    Object.assign(window, { drawn });
    const look = () => {
      const label = document.querySelectorAll('.device-label')[1];
      if (!label) return;
      const marks = ['held', 'deaf'].filter((mark) => label.querySelector(`.device-${mark}`));
      const now = marks.join(' ') || 'clean';
      if (drawn.at(-1) !== now) drawn.push(now);
    };
    new MutationObserver(look).observe(document.body, { subtree: true, childList: true, attributes: true });
  });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
  await inspectorStarted(page, 1);
  return page.evaluate(() => (window as unknown as { drawn: string[] }).drawn);
}

test('a screen with its loops paused, deleted and undone, has no pause mark until its new page is held', async ({
  page,
}) => {
  await openWith(page, '/frames.html');
  const height = () =>
    page
      .locator('.device')
      .nth(1)
      .evaluate((el) => (el as HTMLElement).style.height);
  const away = await middle(page, '.toolbar');
  await page.mouse.move(away.x, away.y);
  const held = secondLabel(page).locator('.device-held');
  await expect(held).toBeVisible({ timeout: 15_000 });
  // Its page is shorter than the device, and the screen follows it.
  await expect.poll(height).not.toBe('844px');
  const before = await height();

  expect((await deleteAndUndo(page))[0]).toBe('clean');
  await page.mouse.move(away.x, away.y);
  await expect(held).toBeVisible({ timeout: 15_000 });
  await expect.poll(height).toBe(before);
});

test('a screen whose page wasn’t answering, used anyway, deleted and undone, says neither', async ({ page }) => {
  await page.route('http://localhost:4420/bare.html', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><button>Press</button>' }),
  );
  await openWith(page, '/tall.html');
  await screen(page, 1)
    .locator('body')
    .evaluate(() => {
      location.href = '/bare.html';
    });
  const deaf = secondLabel(page).locator('.device-deaf');
  await expect(deaf).toContainText('Page not answering');
  await deaf.getByRole('button', { name: 'Use anyway' }).click();

  expect(await deleteAndUndo(page)).toEqual(['clean']);
  await expect(deaf).toHaveCount(0);
});
