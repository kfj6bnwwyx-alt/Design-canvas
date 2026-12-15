import fs from 'node:fs/promises';
import { expect, type Page, test } from '@playwright/test';
import { clearBoardBeforeEach, open } from './helpers.ts';

clearBoardBeforeEach();

const FILE = 'fixtures/vite-react/.canvas/board.json';
const API = '/__canvas/api/board/saved';

/** What a `git pull` does: the file is replaced by another one, here with one more screen, and the stamp kept. */
async function pullOneMoreScreen(): Promise<void> {
  const board = JSON.parse(await fs.readFile(FILE, 'utf8')) as {
    frames: { id: string; x: number }[];
    savedBy?: string;
  };
  const [first] = board.frames;
  board.savedBy = 'a-teammates-tab';
  board.frames.push({ ...first, id: 'pulled-screen', x: first.x + 2000 });
  await fs.writeFile(FILE, JSON.stringify(board, null, 2));
}

/** Wait until the project's board holds `n` screens, so a change made next is made on top of a saved one. */
const savedScreens = (page: Page, n: number) =>
  expect
    .poll(async () => ((await (await page.request.get(API)).json()) as { frames?: unknown[] } | null)?.frames?.length)
    .toBe(n);

test('a board changed on disk shows without a reload, and is not an undo step', async ({ page }) => {
  await open(page);
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await savedScreens(page, 2);

  await pullOneMoreScreen();
  await expect(page.locator('.device')).toHaveCount(3);
  await expect(page.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toBeHidden();

  // Undo has no step that would put the old board back, nor one for the pull; the board is saved as it is.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.locator('.device')).toHaveCount(3);

  // The pulled board is the tab's own now: a change on it saves, with no notice.
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(4);
  await savedScreens(page, 4);
  await expect(page.getByRole('alert').filter({ hasText: 'saved somewhere else' })).toBeHidden();
});

/** A tab with a change that couldn't be sent, then a pull: the tab asks before it takes anything. */
async function unsavedThenPulled(page: Page) {
  await open(page);
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await savedScreens(page, 2);

  await page.route(`**${API}`, (route) => (route.request().method() === 'POST' ? route.abort() : route.continue()));
  // Two more screens here; the pull brings one, so the two boards can't be taken for each other by their size.
  await page.keyboard.press('f');
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(4);
  await pullOneMoreScreen();
  const notice = page.getByRole('alert').filter({ hasText: 'saved somewhere else' });
  await expect(notice).toBeVisible();
  // Neither board has replaced the other.
  await expect(page.locator('.device')).toHaveCount(4);
  await page.unroute(`**${API}`);
  return notice;
}

test('a tab with changes of its own asks before a changed board replaces them: Keep mine', async ({ page }) => {
  const notice = await unsavedThenPulled(page);
  await notice.getByRole('button', { name: 'Keep mine' }).click();
  await savedScreens(page, 4);
  const saved = (await (await page.request.get(API)).json()) as { frames: { id: string }[] };
  expect(saved.frames.map((f) => f.id)).not.toContain('pulled-screen');
  await expect(notice).toBeHidden();
});

test('a tab with changes of its own asks before a changed board replaces them: Reload', async ({ page }) => {
  const notice = await unsavedThenPulled(page);
  await notice.getByRole('button', { name: 'Reload' }).click();
  await expect(page.locator('.device')).toHaveCount(3);
  await expect(notice).toBeHidden();
  const saved = (await (await page.request.get(API)).json()) as { frames: { id: string }[] };
  expect(saved.frames.map((f) => f.id)).toContain('pulled-screen');
});

test('the stamp stays out of the shared file, and a save that changes nothing leaves the file alone', async ({
  page,
}) => {
  await open(page);
  await page.keyboard.press('f');
  await expect(page.locator('.device')).toHaveCount(2);
  await savedScreens(page, 2);
  const text = await fs.readFile(FILE, 'utf8');
  expect(text).not.toContain('savedAt');
  const { mtimeMs } = await fs.stat(FILE);

  // The same board again, as a script would send it: the same stamp comes back and the file isn't written.
  const board = (await (await page.request.get(API)).json()) as { savedAt: number };
  const answer = await page.request.post(API, { data: board });
  expect(((await answer.json()) as { savedAt: number }).savedAt).toBe(board.savedAt);
  expect(await fs.readFile(FILE, 'utf8')).toBe(text);
  expect((await fs.stat(FILE)).mtimeMs).toBe(mtimeMs);
});

test('a file left with merge markers is kept aside before the next save replaces it, and the tabs are told', async ({
  page,
  context,
}) => {
  const kept = `${FILE}.unreadable`;
  const KEPT_NAME = '.canvas/board.json.unreadable';
  const warning = (p: Page) => p.getByRole('alert').filter({ hasText: 'next save keeps that file' });
  const told = (p: Page) => p.getByRole('alert').filter({ hasText: KEPT_NAME });
  try {
    await open(page);
    const other = await context.newPage();
    await open(other);
    await page.keyboard.press('f');
    await expect(page.locator('.device')).toHaveCount(2);
    await savedScreens(page, 2);

    // A pull that stopped half way: the tabs keep their boards, and say the next save will keep the file aside.
    const marked = '<<<<<<< HEAD\n{"version":2}\n=======\n{"version":2,"frames":[]}\n>>>>>>> theirs\n';
    await fs.writeFile(FILE, marked);
    await expect(warning(page)).toBeVisible();
    await expect(warning(other)).toBeVisible();
    await expect(told(page)).toBeHidden();

    await page.keyboard.press('f');
    await expect(page.locator('.device')).toHaveCount(3);
    await savedScreens(page, 3);
    expect(await fs.readFile(kept, 'utf8')).toBe(marked);
    expect(JSON.parse(await fs.readFile(FILE, 'utf8')).frames).toHaveLength(3);

    // Both tabs say which file was kept, with only its name in .canvas/, in place of the warning.
    for (const p of [page, other]) {
      await expect(told(p)).toBeVisible();
      await expect(warning(p)).toBeHidden();
    }
    expect(await told(page).textContent()).toContain(`kept it as ${KEPT_NAME} and`);

    // Dismissed in one tab, it stays in the other; and the next save says nothing more about that file.
    await told(page).getByRole('button', { name: 'Dismiss' }).click();
    await expect(told(page)).toBeHidden();
    await expect(told(other)).toBeVisible();
    await page.keyboard.press('f');
    await expect(page.locator('.device')).toHaveCount(4);
    await savedScreens(page, 4);
    await expect(told(page)).toBeHidden();
  } finally {
    await fs.rm(kept, { force: true });
  }
});
