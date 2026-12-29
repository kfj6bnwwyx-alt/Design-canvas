import { type APIRequestContext, expect, type Page, test } from '@playwright/test';
import {
  chooseAgent,
  chooseRun,
  clearBoardBeforeEach,
  clearComments,
  open,
  openClaude,
  runButton,
  screen,
  screenSettled,
  showComments,
} from './helpers.ts';

// What goes with asking Claude from the board: the model and effort, the queue, and the questions it asks back.
// `claude` is fixtures/fake-claude.mjs here (see playwright.config.ts): real tools and permissions, no model.
clearBoardBeforeEach();

const API = '/__canvas/api/claude';

test.beforeEach(({ request }) => request.post(`${API}/clear`, { data: {} }));
test.afterEach(({ request }) => request.post(`${API}/clear`, { data: {} }));

const box = (page: Page) => page.getByLabel('Message Claude');
const panel = (page: Page) => page.locator('.claude-side');
const turn = (page: Page, prompt: string) => page.locator('.claude-turn', { hasText: prompt });

async function openPanel(page: Page) {
  await open(page);
  await openClaude(page);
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

    await chooseRun(panel(page), { model: 'Haiku', effort: 'Low' });
    await ask(page, 'which flags, two');
    await expect(turn(page, 'two').locator('.claude-text')).toHaveText('model haiku, effort low');
    await expect(turn(page, 'two').locator('.claude-ran')).toHaveText('Ran with claude-haiku-0, low effort');

    // It's the person's, in their browser: nothing of the project or the board has it.
    await page.reload();
    await openClaude(page);
    await expect(runButton(panel(page))).toHaveAccessibleName('Model and effort: Haiku · Low');
    await expect(turn(page, 'two').locator('.claude-ran')).toHaveText('Ran with claude-haiku-0, low effort');
    const saved = await (await page.request.get('/__canvas/api/board/saved')).text();
    expect(saved).not.toContain('haiku');

    await chooseRun(panel(page), { model: 'Default', effort: 'Default' });
    await ask(page, 'which flags, three');
    await expect(turn(page, 'three').locator('.claude-text')).toHaveText('model none, effort none');
  });

  test('is by the box on the board too, and goes with a comment that asks', async ({ page }) => {
    await open(page);
    await clearComments(page);
    await screen(page, 0).locator('.card-header').click();
    await page.getByRole('button', { name: 'Ask Claude about this' }).click();
    const bar = page.locator('.ask-bar');
    await chooseRun(bar, { model: 'Sonnet' });
    // Only Claude's models here: there's no rail of agents.
    await runButton(bar).click();
    await expect(bar.getByRole('group', { name: 'Agent' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await bar.getByLabel('Ask Claude').fill('which flags, from the box');
    await bar.getByRole('button', { name: 'Ask Claude' }).click();
    await expect(turn(page, 'from the box').locator('.claude-text')).toHaveText('model sonnet, effort none');

    await showComments(page);
    await page.keyboard.press('c');
    await screen(page, 0).locator('.card-header').click();
    await page.getByRole('textbox', { name: 'Comment' }).fill('@Claude which flags, in a comment');
    await page.keyboard.press('ControlOrMeta+Enter');
    await openClaude(page);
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
    await expect(runButton(panel(page))).toHaveAccessibleName('Model and effort: Default model');
    await chooseAgent(page, 'Codex');
    await expect(page.getByLabel('Message Codex')).toBeVisible();
    await expect(runButton(panel(page))).toHaveAccessibleName('Agent: Codex');
    await runButton(panel(page)).click();
    await expect(panel(page).getByRole('menuitemradio', { name: 'Opus' })).toHaveCount(0);
    await expect(panel(page).getByRole('menu')).toContainText('set in its own settings');
    await page.keyboard.press('Escape');
    const back = await page.request.post(`${API}/agent`, {
      data: { id: 'claude' },
      headers: { origin: baseURL ?? '' },
    });
    expect(back.ok()).toBe(true);
    await expect(runButton(panel(page))).toHaveAccessibleName('Model and effort: Default model');
  });
});

test.describe('the model and effort menu', () => {
  // The agent is saved with the conversation: a flow that changed it and failed must not leave it for the next.
  const backToClaude = async ({ request, baseURL }: { request: APIRequestContext; baseURL?: string }) => {
    await request.post(`${API}/clear`, { data: {} });
    await request.post(`${API}/agent`, { data: { id: 'claude' }, headers: { origin: baseURL ?? '' } });
  };
  test.beforeEach(backToClaude);
  test.afterEach(backToClaude);

  const menu = (page: Page) => page.getByRole('menu', { name: 'Model and effort' });
  const item = (page: Page, name: string) => menu(page).getByRole('menuitemradio', { name, exact: true });
  const effortFor = (page: Page, model: string) =>
    menu(page).getByRole('menuitem', { name: new RegExp(`^Effort for ${model}: `) });

  test('by the mouse: a row picks the model, a row’s arrow the model and the effort', async ({ page }) => {
    await openPanel(page);
    const button = runButton(panel(page));
    await button.click();
    await item(page, 'Opus').click();
    await expect(menu(page)).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(button).toHaveText('Opus');

    await button.click();
    await expect(item(page, 'Opus')).toBeChecked();
    await effortFor(page, 'Sonnet').click();
    await expect(item(page, 'Default')).toBeChecked();
    await item(page, 'High').click();
    await expect(menu(page)).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(button).toHaveText('Sonnet · High');

    // There is one effort, and every row says it.
    await button.click();
    await expect(effortFor(page, 'Haiku')).toHaveAccessibleName('Effort for Haiku: High');
    // A press outside closes it, one inside a screen too.
    await page.locator('.claude-log').click();
    await expect(menu(page)).toHaveCount(0);
    await button.click();
    await screen(page, 0).locator('.card-header').click();
    await expect(menu(page)).toHaveCount(0);

    // Picking an element brought up its styles.
    await openClaude(page);
    await ask(page, 'which flags, by mouse');
    await expect(turn(page, 'by mouse').locator('.claude-text')).toHaveText('model sonnet, effort high');
  });

  test('by the keyboard alone, and its keys never reach the board', async ({ page }) => {
    await openPanel(page);
    const button = runButton(panel(page));
    const inspect = page.getByRole('radio', { name: /^Inspect/ });
    await expect(inspect).toBeChecked();
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(item(page, 'Default')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(item(page, 'Fable')).toBeFocused();
    await page.keyboard.press('End');
    await expect(item(page, 'Haiku')).toBeFocused();
    await page.keyboard.press('Home');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await expect(item(page, 'Opus')).toBeFocused();

    await page.keyboard.press('ArrowRight');
    await expect(item(page, 'Default')).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(item(page, 'Opus')).toBeFocused();
    await page.keyboard.press('ArrowRight');
    // Esc goes back to the row first, and closes the menu next.
    await page.keyboard.press('Escape');
    await expect(item(page, 'Opus')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(button).toBeFocused();

    await page.keyboard.press(' ');
    await expect(item(page, 'Default')).toBeFocused();
    await page.keyboard.press('h');
    await expect(inspect).toBeChecked();
    await page.keyboard.press('Tab');
    await expect(menu(page).getByRole('menuitemradio', { name: 'Claude' })).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(menu(page).getByRole('menuitemradio', { name: 'Codex' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(item(page, 'Default')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('End');
    await expect(item(page, 'Max')).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(menu(page)).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(button).toHaveText('Fable · Max');

    await page.keyboard.press('ArrowDown');
    await expect(item(page, 'Fable')).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press(' ');
    await expect(button).toHaveText('Opus · Max');
    await expect(menu(page)).toHaveCount(0);
    await expect(inspect).toBeChecked();
    await chooseRun(panel(page), { model: 'Default', effort: 'Default' });
  });

  test('Esc in the box on the board closes the menu and not the box', async ({ page }) => {
    await open(page);
    await screen(page, 0).locator('.card-header').click();
    await page.getByRole('button', { name: 'Ask Claude about this' }).click();
    const bar = page.locator('.ask-bar');
    await runButton(bar).click();
    await effortFor(page, 'Opus').click();
    await page.keyboard.press('Escape');
    await expect(item(page, 'Opus')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
    await expect(bar).toBeVisible();
    await expect(runButton(bar)).toBeFocused();
    await expect(page.locator('.sel-name')).toHaveText('div.card-header');
  });

  test('keeps the focus when what had it goes, and Tab leaves where there’s nowhere across', async ({
    page,
    baseURL,
  }) => {
    await openPanel(page);
    const post = (route: string, data: unknown) =>
      page.request.post(`${API}/${route}`, { data, headers: { origin: baseURL ?? '' } });
    const choose = async (id: string) => expect((await post('agent', { id })).ok()).toBe(true);
    const button = runButton(panel(page));
    const anyMenu = panel(page).getByRole('menu');

    // The agent changed from elsewhere while a row has the focus.
    await button.focus();
    await page.keyboard.press('Enter');
    await expect(item(page, 'Default')).toBeFocused();
    await choose('codex');
    const codexMark = anyMenu.getByRole('menuitemradio', { name: 'Codex' });
    await expect(codexMark).toBeFocused();
    // With no rows there's nothing across from the rail: Tab goes on out of the menu.
    await page.keyboard.press('Shift+Tab');
    await expect(anyMenu).toHaveCount(0);
    await expect(panel(page).getByRole('separator')).toBeFocused();
    await button.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    await expect(anyMenu).toHaveCount(0);
    await choose('claude');

    // A run starting while a mark has the focus disables it.
    await button.focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Tab');
    const claudeMark = menu(page).getByRole('menuitemradio', { name: 'Claude' });
    await expect(claudeMark).toBeFocused();
    expect((await post('ask', { prompt: 'wait forever', mode: 'change' })).ok()).toBe(true);
    await expect(claudeMark).toBeDisabled();
    await expect(item(page, 'Default')).toBeFocused();
    // And the rail can't be Tabbed to from the rows while it runs.
    await page.keyboard.press('Shift+Tab');
    await expect(menu(page)).toHaveCount(0);
    await expect(panel(page).getByRole('separator')).toBeFocused();
    await post('stop', {});
  });

  test('a wheel over it in the box on the board never moves the board, and scrolls it when clipped', async ({
    page,
  }) => {
    await open(page);
    await screen(page, 0).locator('.card-header').click();
    await page.getByRole('button', { name: 'Ask Claude about this' }).click();
    const bar = page.locator('.ask-bar');
    await runButton(bar).click();
    await screenSettled(page, 0);
    const before = await page.locator('.device').first().boundingBox();
    await item(page, 'Opus').hover();
    await page.mouse.wheel(40, 120);
    // Two frames: a pan would have been drawn by then.
    const drawn = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await drawn();
    expect(await page.locator('.device').first().boundingBox()).toEqual(before);

    await menu(page).evaluate((el) => {
      el.style.maxHeight = '80px';
    });
    await item(page, 'Fable').hover();
    await page.mouse.wheel(0, 60);
    await expect.poll(() => menu(page).evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await drawn();
    expect(await page.locator('.device').first().boundingBox()).toEqual(before);
  });

  test('is inside the window with the panel at its narrowest', async ({ page }) => {
    await openPanel(page);
    await page.getByRole('separator', { name: 'Resize the panel' }).focus();
    await page.keyboard.press('Home');
    const inside = async () => {
      const box = await menu(page).boundingBox();
      const view = page.viewportSize();
      if (!box || !view) throw new Error('no menu');
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(view.width);
      expect(box.y + box.height).toBeLessThanOrEqual(view.height);
      // Nothing is cut off inside it either.
      expect(await menu(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    };
    await runButton(panel(page)).click();
    await inside();
    await effortFor(page, 'Haiku').click();
    await inside();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.getByRole('separator', { name: 'Resize the panel' }).dblclick();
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

  test('gives the focus back to the request’s Edit, where ⌫ is harmless', async ({ page }) => {
    // Two screens, one selected, set up before the panel opens: it covers part of a screen wider than what it leaves.
    await open(page);
    await page.locator('.device-label').first().click();
    await page.keyboard.press('ControlOrMeta+d');
    await expect(page.locator('.device')).toHaveCount(2);
    await openClaude(page);
    await ask(page, 'wait forever');
    await expect(turn(page, 'wait forever').locator('.claude-text')).toHaveText('Waiting.');
    await box(page).fill('say hello, first');
    await compose(page, 'Add to queue').click();
    const edit = queue(page).getByRole('button', { name: /^Edit: / });
    const field = queue(page).getByLabel('Change this request');
    const ways = [
      () => queue(page).getByRole('button', { name: 'Cancel' }).click(),
      () => field.press('Escape'),
      () => queue(page).getByRole('button', { name: 'Save' }).click(),
    ];
    for (const way of ways) {
      await edit.click();
      await way();
      await expect(edit).toBeFocused();
      await page.keyboard.press('Backspace');
      await expect(page.locator('.device')).toHaveCount(2);
    }
  });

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
