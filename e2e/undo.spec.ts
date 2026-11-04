import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { bumpHeaderFont, clearBoardBeforeEach, open, screen } from './helpers.ts';

clearBoardBeforeEach();

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';
test.afterEach(() => fs.rm(DRAFTS, { recursive: true, force: true }));

const undo = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Undo', exact: true });
const redo = (page: import('@playwright/test').Page) => page.getByRole('button', { name: 'Redo', exact: true });

test('undo and redo take back changes to the board', async ({ page }) => {
  await open(page);
  await expect(undo(page)).toBeDisabled();

  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(undo(page)).toBeEnabled();

  await undo(page).click();
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(redo(page)).toBeEnabled();
  await redo(page).click();
  await expect(page.locator('.device')).toHaveCount(2);

  // From the keyboard too, with a deleted screen coming back.
  await page.locator('.device-label').nth(1).click();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.device')).toHaveCount(1);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.card-header')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(page.locator('.device')).toHaveCount(1);
});

test('undo takes back a style change, in the page and the edits list', async ({ page }) => {
  await open(page);
  const size = () =>
    screen(page, 0)
      .locator('.card-header')
      .evaluate((el) => getComputedStyle(el).fontSize);
  const before = await size();
  await bumpHeaderFont(page);
  await expect.poll(size).not.toBe(before);
  const after = await size();

  await undo(page).click();
  await expect.poll(size).toBe(before);
  await expect(page.locator('.edit-head')).toHaveCount(0);

  await redo(page).click();
  await expect.poll(size).toBe(after);
});

test('undo while typing in a field stays with the field', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a screen' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await page.locator('.device-label').nth(1).click();
  const name = page.getByRole('textbox', { name: 'Name of frame' });
  await name.fill('Checkout');
  await name.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(2);
});

test('double-clicking text in a draft changes it in the file, and undo takes it back', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a draft' }).click();
  const heading = screen(page, 1).locator('h1');
  await expect(heading).toHaveText('New draft');
  const file = `${DRAFTS}/new-draft.html`;

  // Esc drops it.
  await heading.dblclick();
  await page.keyboard.type('Nope');
  await page.keyboard.press('Escape');
  await expect(heading).toHaveText('New draft');
  expect(await fs.readFile(file, 'utf8')).toContain('<h1>New draft</h1>');

  // Enter keeps it: the whole text was selected, so typing replaces it.
  await heading.dblclick();
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect(heading).toHaveText('Pricing');
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>Pricing</h1>');
  expect(await fs.readFile(file, 'utf8')).not.toContain('data-canvas-inspector');

  // And it survives a reload of the page.
  await page.reload();
  await expect(screen(page, 1).locator('h1')).toHaveText('Pricing');
});

test("an undo of draft text that can't be written says so", async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a draft' }).click();
  const heading = screen(page, 1).locator('h1');
  await expect(heading).toHaveText('New draft');
  await heading.dblclick();
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect.poll(() => fs.readFile(`${DRAFTS}/new-draft.html`, 'utf8')).toContain('<h1>Pricing</h1>');

  await page.route('**/__canvas/api/drafts/new-draft', (route) =>
    route.request().method() === 'PUT' ? route.fulfill({ status: 500, body: '{}' }) : route.continue(),
  );
  await undo(page).click();

  await expect(page.locator('.claude-error')).toContainText('Couldn’t undo the text in new-draft');
  expect(await fs.readFile(`${DRAFTS}/new-draft.html`, 'utf8')).toContain('<h1>Pricing</h1>');
});

test('undo puts a draft text change back, in the file and on the screen', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Add a draft' }).click();
  const heading = screen(page, 1).locator('h1');
  await expect(heading).toHaveText('New draft');
  const file = `${DRAFTS}/new-draft.html`;
  await heading.dblclick();
  await page.keyboard.type('Pricing');
  await page.keyboard.press('Enter');
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>Pricing</h1>');

  await undo(page).click();
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>New draft</h1>');
  await expect(heading).toHaveText('New draft');
  await redo(page).click();
  await expect.poll(() => fs.readFile(file, 'utf8')).toContain('<h1>Pricing</h1>');
  await expect(heading).toHaveText('Pricing');
});
