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

test.describe('the queue', () => {
  const queue = (page: Page) => page.getByRole('region', { name: 'Queue' });
  const rows = (page: Page) => queue(page).getByRole('listitem');
  const compose = (page: Page, name: string) => page.locator('.claude-compose').getByRole('button', { name });

  /** One going for good, and one asked behind it with the button. */
  async function withOneWaiting(page: Page) {
    await openPanel(page);
    await ask(page, 'wait forever');
    await expect(turn(page, 'wait forever').locator('.claude-text')).toHaveText('Waiting.');
    await box(page).fill('say hello, first');
    await compose(page, 'Add to queue').click();
    await expect(rows(page)).toHaveCount(1);
  }

  test('asking while a run goes adds to it; one taken off is gone and the next goes', async ({ page }) => {
    await withOneWaiting(page);
    await expect(box(page)).toHaveValue('');
    await expect(rows(page).first()).toContainText('say hello, first');
    await expect(rows(page).first()).toContainText('Waiting: it is about the whole project, so it runs by itself');
    await ask(page, 'say hello, second');
    await expect(queue(page)).toContainText('2 in the queue');

    await rows(page).first().getByRole('button', { name: 'Remove: say hello, first' }).click();
    await expect(rows(page)).toHaveText([/say hello, second/]);
    await expect(turn(page, 'first')).toHaveCount(0);

    // Stopping the one going lets the other start: the panel's Stop is for everything, so the run is named.
    const id = await turn(page, 'wait forever').getAttribute('data-turn');
    await page.request.post(`${API}/stop`, { data: { id } });
    await expect(turn(page, 'second').locator('.claude-text')).toContainText('You said: say hello, second');
    await expect(queue(page)).toHaveCount(0);
    await expect(compose(page, 'Send')).toBeVisible();
  });

  test('one that waits can say something else before it starts, and that is what runs', async ({ page }) => {
    await withOneWaiting(page);
    await rows(page).first().getByRole('button', { name: 'Edit: say hello, first' }).click();
    const edit = queue(page).getByLabel('Change this request');
    await expect(edit).toBeFocused();
    await expect(edit).toHaveValue('say hello, first');
    await edit.fill('say goodbye instead');
    await edit.press('Escape');
    await expect(rows(page).first()).toContainText('say hello, first');

    await rows(page).first().getByRole('button', { name: /^Edit/ }).click();
    await edit.fill('say goodbye instead');
    await edit.press('Enter');
    await expect(rows(page).first()).toContainText('say goodbye instead');
    const id = await turn(page, 'wait forever').getAttribute('data-turn');
    await page.request.post(`${API}/stop`, { data: { id } });
    await expect(turn(page, 'goodbye').locator('.claude-text')).toContainText('You said: say goodbye instead');
  });

  test('one that starts while it is being changed runs as it was, and what was typed is given back', async ({
    page,
  }) => {
    await withOneWaiting(page);
    await rows(page).first().getByRole('button', { name: /^Edit/ }).click();
    await queue(page).getByLabel('Change this request').fill('say something longer');
    const id = await turn(page, 'wait forever').getAttribute('data-turn');
    await page.request.post(`${API}/stop`, { data: { id } });
    await expect(turn(page, 'first').locator('.claude-text')).toContainText('You said: say hello, first');
    await expect(queue(page).getByRole('alert')).toContainText('started before you saved');
    await queue(page).getByRole('button', { name: 'Move it to the message box' }).click();
    await expect(box(page)).toHaveValue('say something longer');
    await expect(queue(page)).toHaveCount(0);
  });

  test('is the person’s to change: only the canvas’s own page can', async ({ page }) => {
    await withOneWaiting(page);
    const id = await rows(page).first().getAttribute('data-turn');
    for (const [route, data] of [
      ['queue/edit', { id, prompt: 'something else' }],
      ['queue/remove', { id }],
    ] as const) {
      expect((await page.request.post(`${API}/${route}`, { data })).status()).toBe(403);
    }
    await expect(rows(page).first()).toContainText('say hello, first');
  });
});

test.describe('a question', () => {
  const card = (page: Page) => page.getByRole('region', { name: 'Claude asks' });

  test('is asked in the panel, answered with a choice, and the run goes on with it', async ({ page }) => {
    await open(page);
    // It comes from a run started with the panel on something else, and opens it.
    await page.request.post(`${API}/ask`, { data: { prompt: 'ask me about it', mode: 'change' } });
    await expect(card(page)).toContainText('For: ask me about it');
    await expect(card(page)).toContainText('Which layout should the list have?');
    await expect(card(page).getByRole('button', { name: 'Answer' })).toBeDisabled();
    await card(page).getByRole('button', { name: 'Grid' }).click();
    await card(page).getByRole('button', { name: 'Table' }).click();
    await expect(card(page).getByRole('button', { name: 'Grid' })).toHaveAttribute('aria-pressed', 'false');
    await card(page).getByRole('button', { name: 'Answer' }).click();
    await expect(card(page)).toHaveCount(0);
    await expect(turn(page, 'ask me').locator('.claude-text')).toHaveText('So: Table');
    await expect(turn(page, 'ask me').locator('.claude-tool')).toContainText('You answered: Table');
  });

  test('takes several, and words of your own', async ({ page }) => {
    await openPanel(page);
    await ask(page, 'ask me two things');
    await card(page)
      .getByLabel(/^Your own answer: Which layout/)
      .fill('A map');
    await card(page).getByRole('button', { name: 'Rating' }).click();
    await card(page).getByRole('button', { name: 'Price' }).click();
    await card(page)
      .getByLabel(/^Your own answer: What should/)
      .fill('and the seller');
    await page.keyboard.press('Enter');
    await expect(turn(page, 'ask me').locator('.claude-text')).toHaveText('So: A map / Price, Rating, and the seller');
  });

  test('can be skipped, and goes when its run is stopped', async ({ page }) => {
    await openPanel(page);
    await ask(page, 'ask me, skipped');
    await card(page).getByRole('button', { name: 'Skip' }).click();
    await expect(turn(page, 'skipped').locator('.claude-text')).toContainText('The person chose not to answer');
    await ask(page, 'ask me, stopped');
    await expect(card(page)).toBeVisible();
    await page.locator('.claude-compose').getByRole('button', { name: 'Stop' }).click();
    await expect(card(page)).toHaveCount(0);
  });

  test('is the person’s to answer: not a script’s click, nor anyone who found the port', async ({ page }) => {
    await openPanel(page);
    await ask(page, 'ask me yourself');
    const choice = card(page).getByRole('button', { name: 'Grid' });
    await choice.evaluate((el: HTMLElement) => el.click());
    await expect(choice).toHaveAttribute('aria-pressed', 'false');
    await choice.click();
    await card(page)
      .getByRole('button', { name: 'Answer' })
      .evaluate((el: HTMLElement) => el.click());
    const { approvals } = await (await page.request.get(API)).json();
    const data = { id: approvals[0].id, answers: [{ picks: [0], text: '' }] };
    expect((await page.request.post(`${API}/answer`, { data })).status()).toBe(403);
    await expect(card(page)).toBeVisible();
    await card(page).getByRole('button', { name: 'Answer' }).click();
    await expect(turn(page, 'yourself').locator('.claude-text')).toHaveText('So: Grid');
  });
});
