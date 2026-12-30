import { expect, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, open, screen } from './helpers.ts';

clearBoardBeforeEach();

test('a variant starts as a copy of its screen, then keeps its edits to itself', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0); // shared: 14px → 24px

  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(page.locator('.variant-name')).toHaveText('Variant A');
  // It starts as the same version: the shared edit is copied in.
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-list > li')).toHaveCount(2);

  // An edit in the variant stays there… (wait for the click to select there before typing)
  await screen(page, 1).locator('.card-header').click();
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-active/);
  const size = page.locator('.field[title="font-size"] input');
  await size.fill('30');
  await size.press('Enter');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '30px');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-list > li')).toHaveCount(2);

  // …and the original's edits don't reach it.
  await screen(page, 0).locator('.card-header').click();
  await expect(page.locator('.device').nth(0)).toHaveClass(/is-active/);
  await size.fill('18');
  await size.press('Enter');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '18px');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '30px');

  // Renaming shows on the frame; discarding takes the variant's edits with it.
  await page.locator('.device-label').nth(1).click();
  await page.getByRole('textbox', { name: 'Variant name' }).fill('Roomy');
  await expect(page.locator('.variant-name')).toHaveText('Roomy');
  await page.getByRole('button', { name: 'Discard variant' }).click();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
});

test('a variant survives a reload of the board', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await expect(page.locator('.variant-name')).toHaveText('Variant A');
  await page.reload();
  await expect(page.locator('.variant-name')).toHaveText('Variant A');
});

test('sends one version of a page, marking the other not chosen', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0); // the original: 24px
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await screen(page, 1).locator('.card-header').click();
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-active/);
  const size = page.locator('.field[title="font-size"] input');
  await size.fill('30');
  await size.press('Enter');

  // Two versions of / and none picked: the plain Send holds them back.
  await expect(page.getByRole('button', { name: 'Pick a version to send' })).toBeDisabled();

  await page.locator('.device-label').nth(1).click();
  await page.getByRole('button', { name: 'Send this version to Claude' }).click();
  await expect
    .poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json()))
    .toEqual([
      expect.objectContaining({ variant: 'Variant A', changes: [{ prop: 'font-size', from: '14px', to: '30px' }] }),
    ]);
  // The version that wasn't chosen goes along, marked as turned down, for Claude to see what was passed over.
  const [sent] = await page.request.get('/__canvas/api/edits').then((r) => r.json());
  expect(sent.rejected).toEqual([
    expect.objectContaining({ variant: 'Original', changes: [{ prop: 'font-size', from: '14px', to: '24px' }] }),
  ]);
  await expect(page.locator('.edit-state').first()).toHaveText('Not chosen');
  // The original's preview is off: what Claude applies is the variant.
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '14px');

  // Clean up the shared server: discarding the variant withdraws its edit.
  await page.getByRole('button', { name: 'Discard variant' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
});

test('picking a variant sends its edits and removes the other variants, with theirs', async ({ page }) => {
  const size = page.locator('.field[title="font-size"] input');
  const variantWithFont = async (i: number, px: string) => {
    // By its name: the middle of the label can be its "Keep this".
    await page.locator('.device-name').first().click();
    await page.getByRole('button', { name: 'Duplicate as variant' }).click();
    await expect(page.locator('.device')).toHaveCount(i + 1);
    await screen(page, i).locator('.card-header').click();
    await expect(page.locator('.device').nth(i)).toHaveClass(/is-active/);
    await size.fill(px);
    await size.press('Enter');
    await expect(screen(page, i).locator('.card-header')).toHaveCSS('font-size', `${px}px`);
  };
  await open(page);
  await variantWithFont(1, '30');
  await variantWithFont(2, '40');

  await page.locator('.device-label').nth(2).getByRole('button', { name: 'Pick this' }).click();

  await expect(page.locator('.device')).toHaveCount(2);
  await expect
    .poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json()))
    .toEqual([
      expect.objectContaining({ variant: 'Variant B', changes: [{ prop: 'font-size', from: '14px', to: '40px' }] }),
    ]);
  // Variant A's edit went with it; none of its edits are left to come back.
  await page.getByRole('tab', { name: 'Controls' }).click();
  await expect(page.locator('.edit-list > li')).toHaveCount(1);

  // Clean up the shared server.
  await page.locator('.device-label').nth(1).click();
  await page.getByRole('button', { name: 'Discard variant' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
  await page.request.post('/__canvas/api/claude/clear', { data: {} });
});

test('resetting one version never clears another version’s previews', async ({ page }) => {
  await open(page);
  await bumpHeaderFont(page, 0); // original 24px
  await page.locator('.device-label').first().click();
  await page.getByRole('button', { name: 'Duplicate as variant' }).click();
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '24px');

  // Discard the variant's copy: the original keeps its preview.
  await page
    .locator('.edit-list > li')
    .filter({ hasText: 'Variant A' })
    .getByRole('button', { name: 'Discard edit' })
    .click();
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');

  // Give the variant its own edit, choose it: its preview stays, the original's goes.
  await screen(page, 1).locator('.card-header').click();
  await expect(page.locator('.device').nth(1)).toHaveClass(/is-active/);
  const size = page.locator('.field[title="font-size"] input');
  await size.fill('30');
  await size.press('Enter');
  await page.locator('.device-label').nth(1).click();
  await page.getByRole('button', { name: 'Send this version to Claude' }).click();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(screen(page, 1).locator('.card-header')).toHaveCSS('font-size', '30px');

  // Discarding the chosen variant brings the original's version back into play.
  await page.getByRole('button', { name: 'Discard variant' }).click();
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-state')).toHaveText('Not sent');
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
});
