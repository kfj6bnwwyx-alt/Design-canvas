import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';

// The canvas in front of fixtures/static-edit, served by a static file server with no live reload: an edit Claude
// applies to its stylesheet shows only once the page loads again, so verification reloads the screen once before it fails.
test.use({ baseURL: 'http://localhost:4460' });
test.setTimeout(60_000);

const stylesheet = path.resolve('fixtures/static-edit/style.css');
const original = fs.readFileSync(stylesheet, 'utf8');

const screen = (page: Page) => page.locator('.device iframe').first().contentFrame();
const header = (page: Page) => screen(page).locator('.card-header');

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
});

test.afterEach(async ({ request }) => {
  fs.writeFileSync(stylesheet, original);
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
});

/** The source as Claude leaves it once it has applied the edit: a stylesheet no open page has loaded again. */
const claudeEditsStylesheet = (from: string, to: string) => fs.writeFileSync(stylesheet, original.replace(from, to));

async function claudeApplies(page: Page) {
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/status', { data: { id: held.id, status: 'applied' } });
}

/** Padding top 12px to 14px, sent to Claude, which is waiting. */
async function sendPaddingChange(page: Page) {
  await page.goto('/__canvas/');
  await expect(header(page)).toBeVisible();
  await header(page).click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  const top = page.locator('.field[title^="padding-top"] input');
  await top.fill('14');
  await top.press('Enter');
  await expect(header(page)).toHaveCSS('padding-top', '14px');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
}

test('reloads a page that never loaded again, and verifies once it shows the change', async ({ page }) => {
  await sendPaddingChange(page);
  claudeEditsStylesheet('padding-top: 12px', 'padding-top: 14px');
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 25_000 });
  // The preview is gone: the 14px comes from the file the reloaded page loaded.
  await expect(header(page)).toHaveCSS('padding-top', '14px');
  await expect(header(page)).not.toHaveAttribute('style', /padding-top/);
});

test('says the page was reloaded and still shows the old value when the source did not change', async ({ page }) => {
  await sendPaddingChange(page);
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText(
    'Failed: padding-top: wanted 14px, got 12px (the page was reloaded after the apply and still shows this)',
    { timeout: 30_000 },
  );
  // The preview is back on the reloaded page.
  await expect(header(page)).toHaveCSS('padding-top', '14px');
  await expect(page.getByRole('button', { name: /^Send 1 edit to Claude$/ })).toBeEnabled();
});

test('does not reload a page that swapped a stylesheet, and says it took an update and still shows this', async ({
  page,
}) => {
  await sendPaddingChange(page);
  // A hot update of a stylesheet says no new hello: the page swaps a style now and again, with the source unchanged.
  await screen(page)
    .locator('body')
    .evaluate(() => {
      const hot = document.createElement('style');
      document.head.append(hot);
      let n = 0;
      setInterval(() => {
        hot.textContent = `/* update ${++n} */`;
      }, 250);
    });
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText(
    'Failed: padding-top: wanted 14px, got 12px (the page took a stylesheet update after the apply and still shows this)',
    { timeout: 30_000 },
  );
  // Nothing was reloaded: the page still has the style it swapped.
  const swapped = await screen(page)
    .locator('head style')
    .evaluateAll((styles) => styles.some((style) => /update/.test(style.textContent ?? '')));
  expect(swapped).toBe(true);
  await expect(header(page)).toHaveCSS('padding-top', '14px');
});

test('leaves a screen being used in Interact as it is, and says the page did not reload', async ({ page }) => {
  await sendPaddingChange(page);
  await page.getByRole('radio', { name: 'Interact' }).click();
  await screen(page).locator('.body').click();
  claudeEditsStylesheet('padding-top: 12px', 'padding-top: 14px');
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText(
    /^Failed: padding-top: wanted 14px, got 12px \(the page hasn't reloaded since the apply, and wasn't reloaded for the check because someone is using it/,
    { timeout: 30_000 },
  );
});

test('reloads for a token edit too, and verifies when the page declares the new value', async ({ page }) => {
  await page.goto('/__canvas/');
  await expect(header(page)).toBeVisible();
  await page.keyboard.press('Escape');
  const brand = page.locator('.token-list li').filter({ has: page.locator('.token-name', { hasText: /^--brand$/ }) });
  await brand.locator('input[type="color"]').fill('#ff0000');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  claudeEditsStylesheet('--brand: #1f6feb', '--brand: #ff0000');
  await claudeApplies(page);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 25_000 });
});
