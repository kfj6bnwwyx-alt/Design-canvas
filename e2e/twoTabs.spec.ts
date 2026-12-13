import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, connectClaude, open } from './helpers.ts';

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
  const across = async (selector: string) =>
    (await page.locator(selector).count()) + (await other.locator(selector).count());

  // A note is made by the tab that claimed it, which answers Claude with the note's id.
  const made = await call('add_note', { text: 'Once only', near: { page: '/', device: 'Laptop' } });
  expect(made.ok).toBe(true);
  expect(made.id).toBeTruthy();
  await expect.poll(() => across('.note')).toBe(1);
  await expect.poll(async () => (await saved(page)).notes?.length).toBe(1);
  expect((await saved(page)).notes[0].id).toBe(made.id);

  // So is a line, and taking it off.
  const drawn = await call('draw_line', { from: { page: '/', device: 'Laptop' }, to: { page: '/', device: 'Mobile' } });
  expect(drawn.ok).toBe(true);
  await expect.poll(() => across('.connector')).toBe(1);
  await expect.poll(async () => (await saved(page)).connectors?.length).toBe(1);
  expect((await saved(page)).connectors[0].id).toBe(drawn.id);

  // The tab that lost shows its old board until it reloads; then it shows the one saved.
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

test('a run of Claude commands lands in one tab, so a line can end on the note just made', async ({ page, context }) => {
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
  // All of it is in one tab; the other still shows what it had.
  const counts = [await page.locator('.note').count(), await other.locator('.note').count()];
  expect(counts.sort()).toEqual([0, 4]);
  await claude.close();
});
