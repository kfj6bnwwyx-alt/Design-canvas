import { expect, type Page, test } from '@playwright/test';

// The canvas in front of fixtures/tailwind-html, which detection reads as a Tailwind 4 project.
test.use({ baseURL: 'http://localhost:4411' });

const screen = (page: Page) => page.locator('.device iframe').first().contentFrame();

async function selectHeader(page: Page) {
  await page.goto('/__canvas/');
  await expect(screen(page).locator('.card-header')).toBeVisible();
  await screen(page).locator('.card-header').click();
  await expect(page.locator('.sel-name')).toHaveText('div.card-header');
}

const change = (page: Page, prop: string) =>
  page.locator('.changes li').filter({ has: page.locator('.prop', { hasText: new RegExp(`^${prop}`) }) });

test('detects Tailwind and steps through its scale, recording class swaps', async ({ page }) => {
  await selectHeader(page);
  await expect(page.locator('.board-title')).toHaveText(/Tailwind 4$/);

  // Padding top is 12px from `py-3`; one step up is the scale's next value, 14px.
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '14px');
  await expect(change(page, 'padding-top')).toHaveText(/py-3\s*pt-3\.5/);

  // Font size 14px (`text-sm`) steps to the next named size, not 15px.
  const size = page.locator('.field[title^="font-size"] input');
  await size.click();
  await size.press('ArrowUp');
  await expect(screen(page).locator('.card-header')).toHaveCSS('font-size', '16px');
  await expect(change(page, 'font-size')).toHaveText(/text-sm\s*text-base/);
});

test('writes a device-only change with the matching breakpoint prefix', async ({ page }) => {
  await selectHeader(page);
  await page.getByRole('radio', { name: /only$/ }).click();
  const left = page.locator('.field[title^="padding-left"] input');
  await left.click();
  await left.press('ArrowUp');
  // The default screen is Laptop (1280–1439px): Tailwind's `xl` up to 1440px.
  await expect(change(page, 'padding-left')).toHaveText(/16px\s*xl:max-\[1440px\]:pl-5/);
});

test('steps back to the original and drops the change, even though the payload holds classes', async ({ page }) => {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"] input');
  await top.click();
  await top.press('ArrowUp');
  await expect(page.locator('.changes li')).toHaveCount(1);
  await top.press('ArrowDown');
  await expect(page.locator('.changes li')).toHaveCount(0);
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '12px');
});

test('warns when a typed value is off the scale, and still records it', async ({ page }) => {
  await selectHeader(page);
  const top = page.locator('.field[title^="padding-top"]');
  await top.locator('input').fill('13.5');
  await top.locator('input').press('Enter');
  await expect(screen(page).locator('.card-header')).toHaveCSS('padding-top', '13.5px');
  await expect(top).toHaveClass(/is-off-scale/);
  await expect(change(page, 'padding-top')).toHaveText(/py-3\s*pt-\[13\.5px\]\s*Off the Tailwind scale/);

  // One step snaps back onto the scale and the warning goes.
  await top.locator('input').press('ArrowUp');
  await expect(change(page, 'padding-top')).toHaveText(/py-3\s*pt-3\.5$/);
  await expect(top).not.toHaveClass(/is-off-scale/);
});
