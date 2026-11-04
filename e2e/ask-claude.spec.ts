import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, clearComments, open, screen } from './helpers.ts';

// `claude` is fixtures/fake-claude.mjs here (see playwright.config.ts): real tools and permissions, no model.
clearBoardBeforeEach();

const DRAFTS = 'fixtures/vite-react/.canvas/drafts';

test.beforeEach(async ({ request }) => {
  await request.post('/__canvas/api/claude/clear', { data: {} });
});
test.afterEach(() => fs.rm(DRAFTS, { recursive: true, force: true }));

const askBar = (page: Page) => page.locator('.ask-bar');
const labelOf = (page: Page, name: string) => page.locator('.device-label', { hasText: name });

async function addDraft(page: Page) {
  await open(page);
  await page.getByRole('button', { name: 'Add a draft' }).click();
  await expect(screen(page, 1).locator('h1')).toHaveText('New draft');
}

test('a new draft asks what it should be, and Build makes it', async ({ page }) => {
  await addDraft(page);
  // The cursor is already in the box under the draft.
  await expect(askBar(page).getByLabel('Ask Claude')).toBeFocused();
  await page.keyboard.type('A pricing page');
  await askBar(page).getByRole('button', { name: 'Build' }).click();

  await expect(screen(page, 1).locator('.made')).toHaveText('Built by Claude');
  await expect(page.locator('.claude-asked')).toContainText('A pricing page');
  await expect(page.locator('.claude-text')).toHaveText('I built your draft.');
  // It's still the one screen, not a second one beside it.
  await expect(page.locator('.device')).toHaveCount(2);
});

test("a draft's own text can be the brief: Build works with nothing typed", async ({ page }) => {
  await addDraft(page);
  await askBar(page).getByRole('button', { name: 'Build' }).click();
  await expect(screen(page, 1).locator('.made')).toHaveText('Built by Claude');
  await expect(page.locator('.claude-asked')).toContainText('Its text says what it should be');
});

test('exploring a draft draws options; picking one keeps it and removes the rest, and undo brings them back', async ({
  page,
}) => {
  await addDraft(page);
  await askBar(page).getByLabel('Ask Claude').fill('A pricing page');
  await askBar(page).getByRole('button', { name: 'Explore' }).click();

  const compact = labelOf(page, 'Compact');
  await expect(compact.locator('.device-option')).toHaveText('Option');
  await expect(labelOf(page, 'Roomy').locator('.device-pick')).toHaveText('Pick this');
  await expect(labelOf(page, 'New draft').locator('.device-pick')).toHaveText('Keep this');
  await expect(page.locator('.device')).toHaveCount(4);

  await compact.getByRole('button', { name: 'Pick this' }).click();

  // The draft has become the winner, in its own place.
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('.made')).toHaveText('Compact');
  await expect(page.locator('.device-pick')).toHaveCount(0);
  expect(await fs.readFile(`${DRAFTS}/new-draft.html`, 'utf8')).toContain('Compact');

  await page.getByRole('button', { name: 'Undo', exact: false }).first().click();
  await expect(page.locator('.device')).toHaveCount(4);
  await expect(screen(page, 1).locator('h1')).toHaveText('New draft');
});

test('keeping the screen as it was removes the options', async ({ page }) => {
  await addDraft(page);
  await askBar(page).getByLabel('Ask Claude').fill('A pricing page');
  await askBar(page).getByRole('button', { name: 'Explore' }).click();
  await expect(page.locator('.device')).toHaveCount(4);

  await labelOf(page, 'New draft').getByRole('button', { name: 'Keep this' }).click();
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(screen(page, 1).locator('h1')).toHaveText('New draft');
});

test('an element can be asked about directly, with what it is sent along', async ({ page }) => {
  await open(page);
  await screen(page, 0).locator('.card-header').click();
  await askBar(page).getByLabel('Ask Claude').fill('Make this bolder');
  await askBar(page).getByLabel('Ask Claude').press('Enter');

  await expect(page.locator('.claude-about').first()).toContainText('card-header');
  await expect(page.locator('.claude-text')).toContainText('Make this bolder');
});

test('changing source waits for a yes in the panel', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await askBar(page).getByLabel('Ask Claude').fill('change the source');
  await askBar(page).getByRole('button', { name: 'Ask Claude' }).click();

  const card = page.locator('.claude-approval');
  await expect(card).toContainText('Edit');
  await expect(card).toContainText('src/app.css');
  await expect(page.locator('.claude-text')).toHaveCount(0);

  await card.getByRole('button', { name: 'Allow', exact: true }).click();
  await expect(page.locator('.claude-text')).toHaveText('Allowed, so I changed it.');
  await expect(card).toHaveCount(0);
});

test('saying no is passed on, and a run can be stopped', async ({ page }) => {
  await open(page);
  await page.locator('.device-label').first().click();
  await askBar(page).getByLabel('Ask Claude').fill('change the source');
  await askBar(page).getByLabel('Ask Claude').press('Enter');
  await page.getByRole('button', { name: "Don't allow" }).click();
  await expect(page.locator('.claude-text')).toHaveText('Not allowed, so I left it.');

  await page.getByLabel('Message Claude').fill('wait forever');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(page.locator('.claude-text').last()).toHaveText('Waiting.');
  await page.getByRole('button', { name: 'Stop' }).click();
  await expect(page.locator('.claude-note')).toHaveText('Stopped');
  await expect(page.getByRole('button', { name: 'Send' })).toBeVisible();
});

test('the conversation is still there after a reload', async ({ page }) => {
  await open(page);
  await page.getByRole('tab', { name: 'Claude' }).click();
  await page.getByLabel('Message Claude').fill('hello there');
  await page.getByLabel('Message Claude').press('Enter');
  await expect(page.locator('.claude-text')).toContainText('hello there');

  await page.reload();
  await page.getByRole('tab', { name: 'Claude' }).click();
  await expect(page.locator('.claude-text')).toContainText('hello there');
});

test('asking on a comment thread starts Claude straight away', async ({ page }) => {
  await clearComments(page);
  await open(page);
  await page.request.post('/__canvas/api/comments', {
    data: { anchor: { kind: 'screen', page: '/', offset: { x: 0.5, y: 0.5 } }, body: '@Claude tighten this' },
  });
  await page.getByRole('tab', { name: 'Claude' }).click();
  await expect(page.locator('.claude-asked')).toContainText('comment thread');
  await clearComments(page);
});
