import fs from 'node:fs/promises';
import { clearBoardBeforeEach, connectClaude, open, renameScreen, screen } from './helpers.ts';
import { barOff, expect, type Page, test } from './test.ts';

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
  // The last save's own answer may still be on its way through the route above: left there, it fails the next test.
  await page.unrouteAll({ behavior: 'wait' });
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
  for (const tab of [page, other]) await expect(tab.locator('.note')).toHaveCount(4);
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
    await expect(tab.getByRole('searchbox', { name: 'Filter the board' })).toBeVisible();
    // Files left by other runs may be listed there: this document's own file must not be.
    await expect(
      tab.getByRole('region', { name: 'Documents not on the board' }).getByText(`${made.slug}.md`),
    ).toHaveCount(0);
    await tab.keyboard.press('o');
  }
  await claude.close();
});

const secret = { id: 'n_secret', x: 40, y: 400, runs: [{ text: 'Secret plan' }], hiddenFromAI: true };
const seeded = { version: 2, frames, notes: [secret], connectors: [] };

test('a tab that saw a note hidden and un-hides it has it un-hidden at once, though it missed another save', async ({
  page,
  context,
}) => {
  await page.request.post(API, { data: seeded });
  // Events cut, as when the connection dropped: this tab doesn't hear of the other's save and is stale at its next one.
  await page.route('**/__canvas/api/events*', (route) => route.abort());
  await open(page);
  const other = await context.newPage();
  await open(other);
  await renameScreen(other, 'Theirs');
  await expect.poll(async () => (await saved(page)).frames[0].name).toBe('Theirs');

  // Both changed the screen's name, so the clash holds this tab's save back until it keeps its own.
  await renameScreen(page, 'Mine');
  const notice = page.getByRole('alert').filter({ hasText: 'saved somewhere else' });
  await expect(notice).toBeVisible();
  await page.locator('.note').click();
  const box = page.getByRole('checkbox', { name: 'Hide from AI' });
  await expect(box).toBeChecked();
  await box.click();
  await notice.getByRole('button', { name: 'Keep mine' }).click();

  await expect.poll(async () => (await saved(page)).frames[0].name).toBe('Mine');
  expect((await saved(page)).notes[0].hiddenFromAI).toBeFalsy();
  await expect(box).not.toBeChecked();
});

test('a tab that never saw a note hidden never un-hides it nor takes it off, and the line on it stays', async ({
  page,
  context,
}) => {
  const line = { id: 'c_secret', from: { item: 'n_secret' }, to: { item: 'f_one' }, arrow: 'end', dash: false };
  const plain = { ...secret, hiddenFromAI: undefined };
  await page.request.post(API, { data: { version: 2, frames, notes: [plain], connectors: [line] } });
  await page.route('**/__canvas/api/events*', (route) => route.abort());
  await open(page);
  const other = await context.newPage();
  await open(other);
  await renameScreen(other, 'Theirs');
  await expect.poll(async () => (await saved(page)).frames[0].name).toBe('Theirs');
  // Someone hides the note in the project, while this tab hasn't heard.
  const now = await saved(page);
  await other.request.post(API, { data: { ...now, base: now.savedAt, notes: [secret] } });
  expect((await saved(page)).notes[0].hiddenFromAI).toBe(true);

  // This tab takes the note off (and its line) and keeps its board: the note stays, hidden, with its line.
  await renameScreen(page, 'Mine');
  await page.locator('.note').click();
  await page.keyboard.press('Backspace');
  await expect(page.locator('.note')).toHaveCount(0);
  const notice = page.getByRole('alert').filter({ hasText: 'saved somewhere else' });
  await expect(notice).toBeVisible();
  await notice.getByRole('button', { name: 'Keep mine' }).click();
  await expect.poll(async () => (await saved(page)).frames[0].name).toBe('Mine');
  const kept = await saved(page);
  expect(kept.notes.map((n: { id: string }) => n.id)).toEqual(['n_secret']);
  expect(kept.notes[0].hiddenFromAI).toBe(true);
  expect(kept.connectors.map((c: { id: string }) => c.id)).toEqual(['c_secret']);
});

const EVENTS = '**/__canvas/api/events*';
const TRACKED = '/__canvas/api/edits/tracked';
/** The props of every edit the project holds. */
const editedProps = async (page: Page) => {
  const held = (await (await page.request.get(TRACKED)).json()) as {
    edits: { edit: { changes: { prop: string }[] } }[];
  } | null;
  return (held?.edits ?? []).map((t) => t.edit.changes.map((c) => c.prop).sort());
};

/** Select an element of the first screen and bump one of its fields. */
async function bump(page: Page, selector: string, prop: string) {
  await screen(page, 0).locator(selector).first().click();
  const field = page.locator(`.field[title^="${prop}"] input`);
  await field.click();
  await field.press('Shift+ArrowUp');
}

test('edits made in two browsers are both kept, and undo in one leaves the other’s', async ({ page, browser }) => {
  await open(page);
  const context = await browser.newContext();
  await barOff(context);
  const other = await context.newPage();
  await open(other);

  // Each edits an element of its own, and sees the other's without a reload.
  await bump(page, '.card-header', 'font-size');
  await expect(other.locator('.edit-list > li')).toHaveCount(1);
  await expect(screen(other, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await bump(other, 'h1', 'font-size');
  await expect(page.locator('.edit-list > li')).toHaveCount(2);
  await expect.poll(() => editedProps(page)).toEqual([['font-size'], ['font-size']]);

  // Undo in the first takes back its own edit only, in both.
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await expect(screen(page, 0).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(other.locator('.edit-list > li')).toHaveCount(1);
  await expect(screen(other, 0).locator('.card-header')).toHaveCSS('font-size', '14px');
  await expect(page.getByRole('button', { name: 'Undo', exact: true })).toBeDisabled();

  // One discarded in either is gone from both, and stays gone when the other edits on.
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect(other.locator('.edit-list > li')).toHaveCount(0);
  await bump(other, '.card-header', 'font-size');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await expect.poll(() => editedProps(page)).toEqual([['font-size']]);
  await context.close();
});

test('a browser that missed another’s edit saves its own beside it, on the same element too', async ({
  page,
  browser,
}) => {
  await open(page);
  const context = await browser.newContext();
  await barOff(context);
  const other = await context.newPage();
  // This one is never told of anything: it learns of the other's edits as its own save is held back.
  await other.route(EVENTS, (route) => route.abort());
  await open(other);

  await bump(page, '.card-header', 'font-size');
  await expect.poll(() => editedProps(page)).toEqual([['font-size']]);
  await expect(other.locator('.edit-list > li')).toHaveCount(0);

  await bump(other, '.card-header', 'line-height');
  await expect.poll(() => editedProps(page)).toEqual([['font-size', 'line-height']]);
  await expect(screen(other, 0).locator('.card-header')).toHaveCSS('font-size', '24px');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await context.close();
});

/** A tab that wrote a note, then missed the other tab adding a screen. Undo there must go on taking back the note. */
async function missesASave(page: Page, other: Page) {
  await other.route(EVENTS, (route) => route.abort());
  await open(page);
  await open(other);
  await other.keyboard.press('n');
  await other.keyboard.type('Mine');
  await other.keyboard.press('Escape');
  await expect(page.locator('.note')).toHaveCount(1);
  await page.keyboard.press('f');
  await expect.poll(async () => (await saved(page)).frames?.length).toBe(2);
  await expect(other.locator('.device')).toHaveCount(1);
}

async function undoesItsNoteOnly(page: Page, other: Page) {
  await expect(other.locator('.device')).toHaveCount(2);
  await other.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(other.locator('.note')).toHaveCount(0);
  await expect(other.locator('.device')).toHaveCount(2);
  await expect(page.locator('.note')).toHaveCount(0);
  await expect(page.locator('.device')).toHaveCount(2);
}

test('a tab back in view keeps its undo over a save another tab made meanwhile', async ({ page, context }) => {
  const other = await context.newPage();
  await missesASave(page, other);
  await other.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await undoesItsNoteOnly(page, other);
});

test('a tab whose connection comes back takes the save it missed, and keeps its undo', async ({ page, context }) => {
  const other = await context.newPage();
  await missesASave(page, other);
  // The browser tries again in its own time, some seconds after the last failure.
  const connected = other.waitForResponse((r) => r.url().includes('/__canvas/api/events') && r.ok());
  await other.unroute(EVENTS);
  await connected;
  await undoesItsNoteOnly(page, other);
});

const TRACKED_FILE = 'fixtures/vite-react/.canvas/tracked-edits.json';

/** The edits file as it is, once it holds `count` edits. */
async function editsFile(count: number) {
  const read = async () => JSON.parse(await fs.readFile(TRACKED_FILE, 'utf8')) as { edits: unknown[] };
  await expect.poll(async () => (await read().catch(() => ({ edits: [] }))).edits.length).toBe(count);
  return read();
}

test('edits written to the file by something else are taken in, and the tab’s own are kept', async ({ page }) => {
  await open(page);
  await bump(page, 'h1', 'font-size');
  const theirs = (await editsFile(1)).edits[0];
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => editedProps(page)).toEqual([]);
  await bump(page, '.card-header', 'line-height');
  const mine = await editsFile(1);

  // What a pull does: the file now holds a teammate's edit beside this one.
  await fs.writeFile(TRACKED_FILE, JSON.stringify({ ...mine, edits: [...mine.edits, theirs] }, null, 2));
  await expect(page.locator('.edit-list > li')).toHaveCount(2);
  await expect(screen(page, 0).locator('h1')).toHaveCSS('font-size', /px$/);

  // The next change here keeps both.
  await bump(page, '.card-header', 'font-size');
  await expect
    .poll(async () => (await editedProps(page)).map(String).sort())
    .toEqual(['font-size', 'font-size,line-height']);

  // A merge left with its markers is warned of, kept aside at the next change, and nothing is lost.
  await fs.writeFile(TRACKED_FILE, '<<<<<<< HEAD\n{}\n=======\n{}\n>>>>>>> theirs\n');
  await expect(page.getByRole('alert').filter({ hasText: 'saved edits on disk' })).toBeVisible();
  await bump(page, '.card-header', 'padding-top');
  await expect(page.getByRole('alert').filter({ hasText: 'tracked-edits.json' })).toBeVisible();
  await expect.poll(async () => (await editsFile(2)).edits.length).toBe(2);
  expect(await fs.readFile(`${TRACKED_FILE}.unreadable`, 'utf8')).toContain('<<<<<<< HEAD');
  await fs.rm(`${TRACKED_FILE}.unreadable`);
});

test('a browser that edits an element another has already sent ends with one edit of it, nothing lost', async ({
  page,
  browser,
}) => {
  await open(page);
  await bump(page, '.card-header', 'font-size');
  await page.getByRole('button', { name: /^Send 1 edit to Claude$/ }).click();
  await expect(page.locator('.edit-state')).toHaveText('Waiting for Claude');
  await editsFile(1);

  // This one knows what was sent, but not yet the list: its first look finds none, as if read before the other's save.
  const context = await browser.newContext();
  await barOff(context);
  const other = await context.newPage();
  await other.route(EVENTS, (route) => route.abort());
  let looked = false;
  await other.route(`**${TRACKED}`, (route) => {
    if (looked || route.request().method() !== 'GET') return route.continue();
    looked = true;
    return route.fulfill({ json: null });
  });
  await open(other);
  await bump(other, '.card-header', 'line-height');

  await expect(other.locator('.edit-list > li')).toHaveCount(1);
  await expect.poll(async () => (await editedProps(page)).map(String)).toEqual(['font-size,line-height']);
  await expect(other.locator('.edit-state')).toHaveText('Changed since sent');
  await expect(page.locator('.edit-list > li')).toHaveCount(1);
  await expect(page.locator('.edit-state')).toHaveText('Changed since sent');
  await page.getByRole('button', { name: 'Discard edit' }).click();
  await expect.poll(() => page.request.get('/__canvas/api/edits').then((r) => r.json())).toEqual([]);
  await context.close();
});

test('screens Claude adds show in every open tab without a reload, once, whether or not the tab is in view', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  const { claude, call } = await asClaude();
  await other.bringToFront();

  const added = await call('add_screens', { pages: [{ page: '/pricing' }, { page: '/about' }] });
  expect(added.error).toBeUndefined();
  for (const tab of [page, other]) await expect(tab.locator('.device')).toHaveCount(3);
  const removed = await call('remove_screen', { page: '/about' });
  expect(removed.error).toBeUndefined();
  for (const tab of [page, other]) await expect(tab.locator('.device')).toHaveCount(2);
  await claude.close();
});

test('a document’s card placed from one tab’s outline shows in the other, which no longer lists it', async ({
  page,
  context,
}) => {
  const slug = `placed-by-hand-${Date.now()}`;
  const file = `fixtures/vite-react/.canvas/docs/${slug}.md`;
  await fs.mkdir('fixtures/vite-react/.canvas/docs', { recursive: true });
  await open(page);
  const other = await context.newPage();
  await open(other);
  // Written by something else than Claude or the canvas: no card is made for it.
  await fs.writeFile(file, 'Nobody has a card for this.\n');
  try {
    for (const tab of [page, other]) await tab.keyboard.press('o');
    const unplaced = (tab: Page) => tab.getByRole('region', { name: 'Documents not on the board' });
    await expect(unplaced(other).getByText(`${slug}.md`)).toBeVisible();
    await unplaced(page)
      .getByRole('listitem')
      .filter({ hasText: `${slug}.md` })
      .getByRole('button', { name: 'Place' })
      .click();
    for (const tab of [page, other]) await expect(tab.locator(`.doc-card[data-doc="${slug}"]`)).toHaveCount(1);
    await expect(unplaced(other).getByText(`${slug}.md`)).toHaveCount(0);
  } finally {
    await fs.rm(file, { force: true });
  }
});
