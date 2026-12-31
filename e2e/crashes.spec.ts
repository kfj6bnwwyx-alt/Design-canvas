import { clearBoardBeforeEach, clearComments, open, openClaude, screen, showComments } from './helpers.ts';
import { expect, type Page, test } from './test.ts';

// A panel broken on purpose: the board, the screens' pages and what's typed to Claude stay as they were. Dates are what
// only one part draws here, so making them throw breaks that part and no other.
clearBoardBeforeEach();
test.afterEach(({ page }) => clearComments(page));

type Breakable = 'toLocaleString' | 'toLocaleTimeString';

/** Make `method` throw in the canvas's page while `window.__broken` is set. */
const breakable = (page: Page, method: Breakable) =>
  page.addInitScript((name) => {
    if (window !== window.top) return;
    const real = Date.prototype[name];
    Date.prototype[name] = function (this: Date, ...args: []) {
      if ((window as { __broken?: boolean }).__broken) throw new Error('broken on purpose');
      return real.apply(this, args);
    };
  }, method);

const setBroken = (page: Page, broken: boolean) =>
  page.evaluate((value) => {
    (window as { __broken?: boolean }).__broken = value;
  }, broken);

const message = (page: Page) => page.getByLabel('Message Claude');
const crash = (page: Page, name: string) => page.getByRole('alert').filter({ hasText: `${name} stopped working.` });

/** Left in the first screen's page: gone if the page loads again. */
const markPage = (page: Page) =>
  screen(page, 0)
    .locator('body')
    .evaluate((el) => el.setAttribute('data-kept', 'yes'));

async function expectBoardAsItWas(page: Page) {
  await expect(screen(page, 0).locator('body')).toHaveAttribute('data-kept', 'yes');
  await expect(message(page)).toHaveValue('half a thought');
  await expect(page.getByRole('heading', { name: 'The canvas stopped drawing' })).toHaveCount(0);
}

test('the comments list failing leaves the board and what’s typed, and Try again draws it', async ({ page }) => {
  await breakable(page, 'toLocaleString');
  await open(page);
  await openClaude(page);
  await clearComments(page);
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'canvas', x: 40, y: 40 }, body: 'Roomier, please' },
  });
  await showComments(page);
  await expect(page.locator('.app > .panel').getByText('Roomier, please')).toBeVisible();
  await page.locator('.panel-tabs [data-tab="controls"]').click();
  await message(page).fill('half a thought');
  await markPage(page);

  await setBroken(page, true);
  await page.locator('.panel-tabs [data-tab="comments"]').click();
  await expect(crash(page, 'Comments')).toBeVisible();
  await expectBoardAsItWas(page);

  await setBroken(page, false);
  await crash(page, 'Comments').getByRole('button', { name: 'Try again' }).click();
  await expect(page.locator('.app > .panel').getByText('Roomier, please')).toBeVisible();
  await expectBoardAsItWas(page);
});

test('Activity failing leaves Claude’s panel, the board and what’s typed', async ({ page }) => {
  await breakable(page, 'toLocaleTimeString');
  await open(page);
  await openClaude(page);
  // A comment is an event in the Activity list, which says when.
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'canvas', x: 40, y: 40 }, body: 'Roomier, please' },
  });
  await message(page).fill('half a thought');
  await markPage(page);

  await setBroken(page, true);
  await page.locator('.claude-side .activity-toggle').click();
  await expect(crash(page, 'Activity')).toBeVisible();
  await expectBoardAsItWas(page);

  await setBroken(page, false);
  await crash(page, 'Activity').getByRole('button', { name: 'Try again' }).click();
  await expect(crash(page, 'Activity')).toHaveCount(0);
  await expectBoardAsItWas(page);
});
