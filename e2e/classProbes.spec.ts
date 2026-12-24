import { expect, type Page, test } from '@playwright/test';

// Where the canvas can't read a project's source for a value, it asks the live page what a class does: a Bootstrap
// project whose Sass is made of functions (fixtures/bootstrap-probe), and a Tailwind 4 project whose palette isn't known
// whole, so it can't tell `bg-noise` from `bg-sand` by name (fixtures/tailwind-probe).

const screen = (page: Page) => page.locator('.device iframe').first().contentFrame();
const change = (page: Page, prop: string) =>
  page.locator('.changes li').filter({ has: page.locator('.prop', { hasText: new RegExp(`^${prop}`) }) });

test.describe('Bootstrap whose Sass could not be read', () => {
  test.use({ baseURL: 'http://localhost:4470' });

  test.beforeEach(async ({ request }) => {
    await request.delete('/__canvas/api/board/saved');
  });

  async function selectNote(page: Page) {
    await page.goto('/__canvas/');
    const note = screen(page).locator('p.note');
    await expect(note).toBeVisible();
    // The page's answer comes with a line in the detection note, which the board's title carries.
    await expect(page.locator('.board-title')).toHaveAttribute('title', /read from the live page.*p-3.*text-brand/s);
    await note.click();
    await expect(page.locator('.sel-name')).toHaveText('p.note');
    return note;
  }

  test('names the spacer the page gave, not Bootstrap’s default', async ({ page }) => {
    await selectNote(page);
    // `$spacers` can't be read; the page's `p-3` is 22px, where Bootstrap's own is 16px. A step down from it lands on
    // `pt-2` (8px) by the page's spacers; by Bootstrap's it would be 16px, `pt-3`.
    const top = page.locator('.field[title^="padding-top"] input');
    await top.click();
    await top.press('ArrowDown');
    await expect(screen(page).locator('p.note')).toHaveCSS('padding-top', '8px');
    await expect(change(page, 'padding-top')).toHaveText(/p-3\s*pt-2/);
  });

  test('names the theme colour the page gave', async ({ page }) => {
    const note = await selectNote(page);
    const alpha = page.locator('.field[title^="color"] input[aria-label="color alpha"]');
    await alpha.fill('50');
    await alpha.press('Enter');
    await expect(note).toHaveCSS('color', 'rgba(128, 0, 128, 0.5)');
    await expect(change(page, 'color')).toHaveText(/text-brand text-opacity-50$/);
  });

  test('says in the detection note what it read from the page and what the page gave nothing for', async ({ page }) => {
    await selectNote(page);
    const title = await page.locator('.board-title').getAttribute('title');
    expect(title).toMatch(/asks the live page for those/);
    expect(title).toMatch(/read from the live page, whose Sass couldn't be read: p-3, p-4, text-primary, text-brand/);
    expect(title).toMatch(/the page gave nothing for p-1, p-2, p-5, which stay at Bootstrap's defaults/);
  });
});

test.describe('Bootstrap with no Sass and no built CSS, as with a dev server that keeps its CSS in memory', () => {
  test.use({ baseURL: 'http://localhost:4480' });

  test.beforeEach(async ({ request }) => {
    await request.delete('/__canvas/api/board/saved');
  });

  test('asks the live page for every value, and steps by what the page says', async ({ page }) => {
    await page.goto('/__canvas/');
    const note = screen(page).locator('p.note');
    await expect(note).toBeVisible();
    await expect(page.locator('.board-title')).toHaveAttribute(
      'title',
      /read from the live page, since no source says what changed: p-2, p-3, p-4, text-primary/s,
    );
    await note.click();
    // The page's `p-3` is 22px, where Bootstrap's own is 16px: a step down lands on `pt-2` (8px) by the page's spacers,
    // and would be `pt-3` (16px) by Bootstrap's.
    const top = page.locator('.field[title^="padding-top"] input');
    await top.click();
    await top.press('ArrowDown');
    await expect(note).toHaveCSS('padding-top', '8px');
    await expect(change(page, 'padding-top')).toHaveText(/p-3\s*pt-2/);
  });
});

test.describe('Tailwind whose palette is not known whole', () => {
  test.use({ baseURL: 'http://localhost:4473' });

  test.beforeEach(async ({ request }) => {
    await request.delete('/__canvas/api/board/saved');
  });

  test('reads a name as a colour only if the page says it sets one', async ({ page }) => {
    await page.goto('/__canvas/');
    const panel = screen(page).locator('.panel');
    await expect(panel).toBeVisible();
    await panel.click();
    await expect(page.locator('.sel-name')).toHaveText('section.panel');
    // Asked once the element is selected; the answer is a line in the detection note.
    await expect(page.locator('.board-title')).toHaveAttribute('title', /bg-sand sets a colour; bg-noise doesn't/);

    // `bg-noise` comes first in the element's classes and is a guess; the page says `bg-sand` is the colour.
    const alpha = page.locator('.field[title^="background-color"] input[aria-label$="alpha"]');
    await alpha.fill('50');
    await alpha.press('Enter');
    await expect(change(page, 'background-color')).toHaveText(/bg-sand\s*bg-sand\/50/);
  });
});
