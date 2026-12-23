import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import { bumpHeaderFont, inspectorStarted, open, screen } from './helpers.ts';

// An edit whose code change reaches the page as a hot update (Vite and React here: the component draws again, and no
// stylesheet changes): the canvas knows the code changed and the page took it, so an edit that still isn't right fails
// with no reload, and what was open in the page stays open.

const app = path.resolve('fixtures/vite-react/src/App.tsx');
const original = fs.readFileSync(app, 'utf8');
const HEADER = '<div className="card-header">';
test.setTimeout(60_000);

test.beforeEach(async ({ request }) => {
  await request.delete('/__canvas/api/board/saved');
});

test.afterEach(async ({ request }) => {
  fs.writeFileSync(app, original);
  const held = await request.get('/__canvas/api/edits').then((r) => r.json());
  for (const e of held) await request.post('/__canvas/api/edits/withdraw', { data: { id: e.id } });
});

async function claudeApplies(page: Page) {
  const [held] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  await page.request.post('/__canvas/api/edits/status', { data: { id: held.id, status: 'applied' } });
}

/** A count the page keeps to itself. */
const button = (page: Page) => screen(page, 0).locator('.button').first();

/** The header made 10px bigger and sent, with something open in the page that a reload would lose. */
async function sendBiggerHeader(page: Page) {
  await open(page);
  await inspectorStarted(page, 0);
  await button(page).evaluate((el) => (el as HTMLElement).click());
  await expect(button(page)).toHaveText('Clicked 1 times');
  await bumpHeaderFont(page);
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
}

/** Claude gives the header this size in the component, which the page takes as a hot update. */
async function claudeWrites(page: Page, fontSize: number) {
  fs.writeFileSync(
    app,
    original.replace(HEADER, `<div className="card-header" style={{ fontSize: ${fontSize} }} title="hot">`),
  );
  await expect(screen(page, 0).locator('.card-header')).toHaveAttribute('title', 'hot');
  await claudeApplies(page);
}

test('a hot update with the wrong value fails without a reload, and the page keeps its state', async ({ page }) => {
  await sendBiggerHeader(page);
  await claudeWrites(page, 21);
  await expect(page.locator('.edit-state')).toHaveText(
    'Failed: font-size: wanted 24px, got 21px (the page took a hot update of the code after the edit was sent and still shows this)',
    { timeout: 30_000 },
  );
  await expect(button(page)).toHaveText('Clicked 1 times');
});

test('a hot update with the right value, written as an inline style over the preview, is verified as it is', async ({
  page,
}) => {
  await sendBiggerHeader(page);
  await claudeWrites(page, 24);
  await expect(page.locator('.edit-state')).toHaveText('Verified', { timeout: 30_000 });
  await expect(button(page)).toHaveText('Clicked 1 times');
});
