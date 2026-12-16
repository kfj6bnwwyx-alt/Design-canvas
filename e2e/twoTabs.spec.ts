import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, open, renameScreen } from './helpers.ts';

clearBoardBeforeEach();

const API = '/__canvas/api/board/saved';
const frames = [
  { id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 },
  { id: 'f_two', path: '/', device: 'Mobile', x: 1700, y: 0 },
];
const saved = async (page: Page) => (await page.request.get(API)).json();

/** What Claude's tools answer, as `{ error }` for a refusal. */
async function asClaude() {
  const claude = await connectClaude();
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = await claude.callTool({ name, arguments: args });
    const said = (r.content as { text: string }[])[0].text;
    return r.isError ? { error: said } : JSON.parse(said);
  };
  return { claude, call };
}

test('what Claude puts on the board is put there once, with two tabs open', async ({ page, context }) => {
  await page.request.post(API, { data: { version: 2, frames, notes: [], connectors: [] } });
  await open(page);
  const other = await context.newPage();
  await open(other);
  const { claude, call } = await asClaude();

  // A note is made by the tab that claimed it, which answers Claude with the note's id.
  const made = await call('add_note', { text: 'Once only', near: { page: '/', device: 'Laptop' } });
  expect(made.ok).toBe(true);
  expect(made.id).toBeTruthy();
  await expect(page.locator('.note')).toHaveCount(1);
  await expect(other.locator('.note')).toHaveCount(1);
  await expect.poll(async () => (await saved(page)).notes?.length).toBe(1);
  expect((await saved(page)).notes[0].id).toBe(made.id);

  // So is a line, and taking it off.
  const drawn = await call('draw_line', { from: { page: '/', device: 'Laptop' }, to: { page: '/', device: 'Mobile' } });
  expect(drawn.ok).toBe(true);
  await expect(page.locator('.connector')).toHaveCount(1);
  await expect(other.locator('.connector')).toHaveCount(1);
  await expect.poll(async () => (await saved(page)).connectors?.length).toBe(1);
  expect((await saved(page)).connectors[0].id).toBe(drawn.id);

  // The tab that lost follows the saved board by itself (one note and one line in each, never two), reloaded or not.
  await page.reload();
  await other.reload();
  await expect(page.locator('.note')).toHaveCount(1);
  await expect(other.locator('.note')).toHaveCount(1);
  await expect(page.locator('.connector')).toHaveCount(1);
  await expect(other.locator('.connector')).toHaveCount(1);
  expect((await saved(page)).notes).toHaveLength(1);
  expect((await saved(page)).connectors).toHaveLength(1);
  await claude.close();
});

test('a change saved in one tab shows in the other without a reload, and the saving tab keeps its undo', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(other.locator('.device')).toHaveCount(1);

  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(other.locator('.device')).toHaveCount(2);
  await expect(page.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toBeHidden();
  await expect(other.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toBeHidden();

  // The saving tab was not reloaded: its undo still has the step, and the other follows it back.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(1);
  await expect(other.locator('.device')).toHaveCount(1);
});

test('a tab that follows the other tab’s save keeps its own undo, which leaves the other tab’s work', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await open(other);

  // This tab writes a note, and the other follows it.
  await page.keyboard.press('n');
  await page.keyboard.type('Mine');
  await page.keyboard.press('Escape');
  await expect(page.locator('.note')).toHaveCount(1);
  await expect(other.locator('.note')).toHaveCount(1);

  // The other tab adds a screen, and this one follows that.
  await other.keyboard.press('f');
  await expect(other.locator('.device')).toHaveCount(2);
  await expect(page.locator('.device')).toHaveCount(2);

  // Undo here still takes back the note, and only the note: the other tab's screen stays, in both.
  await page.locator('.stage').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.note')).toHaveCount(0);
  await expect(page.locator('.device')).toHaveCount(2);
  await expect(other.locator('.note')).toHaveCount(0);
  await expect(other.locator('.device')).toHaveCount(2);
});

test('a tab with changes of its own is asked, not overwritten, by the other tab saving, when they clash', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  await other.route(`**${API}`, (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await renameScreen(other, 'Unsent');

  await renameScreen(page, 'Saved');
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  const notice = other.getByRole('alert').filter({ hasText: 'saved somewhere else' });
  await expect(notice).toBeVisible();
  await expect(other.locator('.device')).toHaveCount(1);
  await expect(other.locator('.device-label .device-name').first()).toHaveText('Unsent');
});

test('a tab with changes of its own takes the other tab’s save in with them, when they differ', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  await other.route(`**${API}`, (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  await other.keyboard.press('f');
  await expect(other.locator('.device')).toHaveCount(2);

  await page.keyboard.press('f');
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(3);
  // Three screens from the other tab's save and one of its own: nothing is asked.
  await expect(other.locator('.device')).toHaveCount(4);
  await expect(other.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toBeHidden();
  await expect(other.getByRole('alert').filter({ hasText: 'were added to this board' })).toBeVisible();

  // Undo in this tab takes back its own screen only.
  await other.locator('.stage').click({ position: { x: 5, y: 5 } });
  await other.keyboard.press('ControlOrMeta+z');
  await expect(other.locator('.device')).toHaveCount(3);
});

test('a tab coming back into view is not asked over its own save that lands while it looks', async ({ page }) => {
  await open(page);
  await expect(page.locator('.device')).toHaveCount(1);
  let releaseLook = () => {};
  let releaseSave = () => {};
  const looking = new Promise<void>((resolve) => {
    releaseLook = resolve;
  });
  const answering = new Promise<void>((resolve) => {
    releaseSave = resolve;
  });
  let asked = false;
  // The look at the saved board is held until the save has landed; the save's own answer is held until after that.
  await page.route(`**${API}`, async (route) => {
    if (route.request().method() === 'POST') {
      const response = await route.fetch();
      await answering;
      return route.fulfill({ response });
    }
    if (asked) return route.continue();
    asked = true;
    await looking;
    return route.continue();
  });
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  // Back in view with the change not yet sent (it waits out a short delay): nothing is queued, so the tab looks.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect.poll(async () => (await saved(page))?.frames?.length).toBe(2);
  // The look answers with the tab's own save, which its answer has not reached yet.
  const looked = page.waitForResponse((r) => r.url().endsWith(API) && r.request().method() === 'GET');
  releaseLook();
  await looked;
  releaseSave();
  // A tab asked about a change that was its own would stop saving until the person chose: this one saves on.
  await page.keyboard.press('f');
  await expect.poll(async () => (await saved(page))?.frames?.length).toBe(3);
  await expect(page.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toBeHidden();
});

test('a run of Claude commands lands in one tab, so a line can end on the note just made', async ({
  page,
  context,
}) => {
  await page.request.post(API, { data: { version: 2, frames, notes: [], connectors: [] } });
  await open(page);
  const other = await context.newPage();
  await open(other);
  const { claude, call } = await asClaude();

  for (let i = 1; i <= 4; i++) {
    const note = await call('add_note', { text: `Note ${i}`, near: { page: '/', device: 'Laptop' } });
    expect(note.ok).toBe(true);
    const line = await call('draw_line', { from: { note: note.id }, to: { page: '/', device: 'Mobile' } });
    expect(line.error).toBeUndefined();
    expect(line.ok).toBe(true);
  }
  await expect.poll(async () => (await saved(page)).notes?.length).toBe(4);
  await expect.poll(async () => (await saved(page)).connectors?.length).toBe(4);
  // All of it was done in one tab, and the other follows it.
  const counts = [await page.locator('.note').count(), await other.locator('.note').count()];
  expect(counts.sort()).toEqual([4, 4]);
  await claude.close();
});

test('a card for a document Claude made shows in every open tab without a reload, and is not offered as unplaced', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  const { claude, call } = await asClaude();

  const made = await call('write_doc', { title: 'Seen by both', text: 'One card, two tabs.' });
  expect(made.created).toBe(true);
  for (const tab of [page, other]) {
    await expect(tab.locator(`.doc-card[data-doc="${made.slug}"]`)).toHaveCount(1);
  }
  await expect.poll(async () => (await saved(page)).docs?.length).toBe(1);

  // Neither tab lists it under Not on the board, though the board never reloaded.
  for (const tab of [page, other]) {
    await tab.keyboard.press('o');
    await expect(tab.getByRole('complementary', { name: /outline/i }).or(tab.locator('.outline'))).toBeVisible();
    // Files left by other runs may be listed there: this document's own file must not be.
    await expect(
      tab.getByRole('region', { name: 'Documents not on the board' }).getByText(`${made.slug}.md`),
    ).toHaveCount(0);
    await tab.keyboard.press('o');
  }
  await claude.close();
});
