import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, clearComments, open, screen } from './helpers.ts';

// What goes with asking Claude from the board: the model and effort, the queue, and the questions it asks back.
// `claude` is fixtures/fake-claude.mjs here (see playwright.config.ts): real tools and permissions, no model.
clearBoardBeforeEach();

const API = '/__canvas/api/claude';

test.beforeEach(({ request }) => request.post(`${API}/clear`, { data: {} }));
test.afterEach(({ request }) => request.post(`${API}/clear`, { data: {} }));

const claudeTab = (page: Page) => page.getByRole('tab', { name: 'Claude' });
const box = (page: Page) => page.getByLabel('Message Claude');
const panel = (page: Page) => page.locator('.claude-panel');
const turn = (page: Page, prompt: string) => page.locator('.claude-turn', { hasText: prompt });

async function openPanel(page: Page) {
  await open(page);
  await claudeTab(page).click();
}

async function ask(page: Page, prompt: string) {
  await box(page).fill(prompt);
  await box(page).press('Enter');
}

test.describe('the model and effort', () => {
  test('nothing chosen passes no flag; what is chosen reaches the command, stays after a reload, and is said', async ({
    page,
  }) => {
    await openPanel(page);
    await ask(page, 'which flags, one');
    await expect(turn(page, 'one').locator('.claude-text')).toHaveText('model none, effort none');

    await panel(page).getByLabel('Model').selectOption('haiku');
    await panel(page).getByLabel('Effort').selectOption('low');
    await ask(page, 'which flags, two');
    await expect(turn(page, 'two').locator('.claude-text')).toHaveText('model haiku, effort low');
    await expect(turn(page, 'two').locator('.claude-ran')).toHaveText('Ran with claude-haiku-0, low effort');

    // It's the person's, in their browser: nothing of the project or the board has it.
    await page.reload();
    await claudeTab(page).click();
    await expect(panel(page).getByLabel('Model')).toHaveValue('haiku');
    await expect(panel(page).getByLabel('Effort')).toHaveValue('low');
    await expect(turn(page, 'two').locator('.claude-ran')).toHaveText('Ran with claude-haiku-0, low effort');
    const saved = await (await page.request.get('/__canvas/api/board/saved')).text();
    expect(saved).not.toContain('haiku');

    await panel(page).getByLabel('Model').selectOption('default');
    await panel(page).getByLabel('Effort').selectOption('default');
    await ask(page, 'which flags, three');
    await expect(turn(page, 'three').locator('.claude-text')).toHaveText('model none, effort none');
  });

  test('is by the box on the board too, and goes with a comment that asks', async ({ page }) => {
    await open(page);
    await clearComments(page);
    await screen(page, 0).locator('.card-header').click();
    await page.getByRole('button', { name: 'Ask Claude about this' }).click();
    const bar = page.locator('.ask-bar');
    await bar.getByLabel('Model').selectOption('sonnet');
    await bar.getByLabel('Ask Claude').fill('which flags, from the box');
    await bar.getByRole('button', { name: 'Ask Claude' }).click();
    await expect(turn(page, 'from the box').locator('.claude-text')).toHaveText('model sonnet, effort none');

    await page.getByRole('tab', { name: 'Comments' }).click();
    await page.keyboard.press('c');
    await screen(page, 0).locator('.card-header').click();
    await page.getByRole('textbox', { name: 'Comment' }).fill('@Claude which flags, in a comment');
    await page.keyboard.press('ControlOrMeta+Enter');
    await claudeTab(page).click();
    await expect(turn(page, 'in a comment').locator('.claude-text')).toHaveText('model sonnet, effort none');
    await clearComments(page);
  });

  test('one the canvas doesn’t offer is refused, and nothing runs', async ({ page }) => {
    for (const run of [{ model: 'nonsense' }, { effort: 'highest' }, { model: '--resume' }, 'opus']) {
      const res = await page.request.post(`${API}/ask`, { data: { prompt: 'which flags', mode: 'change', run } });
      expect(res.status()).toBe(400);
      expect((await res.json()).error).toContain("isn't one the canvas offers");
      const sent = await page.request.post('/__canvas/api/edits', { data: { edits: [], run } });
      expect(sent.status()).toBe(400);
    }
    expect((await (await page.request.get(API)).json()).turns).toEqual([]);
  });

  test('doesn’t show for another agent', async ({ page, baseURL }) => {
    await openPanel(page);
    await expect(panel(page).getByLabel('Model')).toBeVisible();
    await panel(page).getByLabel('Agent').selectOption('codex');
    await expect(page.getByLabel('Message Codex')).toBeVisible();
    await expect(panel(page).getByLabel('Model')).toHaveCount(0);
    const back = await page.request.post(`${API}/agent`, {
      data: { id: 'claude' },
      headers: { origin: baseURL ?? '' },
    });
    expect(back.ok()).toBe(true);
    await expect(panel(page).getByLabel('Model')).toBeVisible();
  });
});
