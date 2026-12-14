// Drafts nobody shows any more (SPEC.md, "Drafts"): a screen deleted from the board leaves its draft behind, on
// purpose, since undo can bring the screen back. As the canvas starts, a draft whose file is unchanged for 14 days and
// that is on no screen of the saved board, nor reached by navigation from a draft that is (a landing page's checkout,
// `draftLinks.ts`), is moved to `.canvas/drafts/.removed/`, never deleted, and named in what the canvas prints, so it
// can be moved back.
// Keeping a wanted draft matters more than tidiness, so nothing moves without a board the shell would read
// (`parseBoard`: none, a newer version's, or one with no screens), nor for a month after a saved board couldn't be read
// and was set aside; and a draft named anywhere in the board, the comments file or a set-aside board stays.

import fs from 'node:fs/promises';
import path from 'node:path';
import { DRAFT_BASE, DRAFT_FOLDER, draftSlug } from '../src/shared/drafts.ts';
import { parseBoard } from '../src/shell/boardParse.ts';
import { linkedDrafts, mentionedDrafts } from './draftLinks.ts';
import { canvasFile, listOwnFolder, makeOwnFolder, readOwnFile, renameOwnFile } from './ownFile.ts';

/** How long a draft no screen shows stays where it is. */
export const TIDY_AFTER = 14 * 24 * 60 * 60 * 1000;
const REMOVED = '.removed';
/** How long after a saved board was set aside as unreadable nothing moves: it may yet be mended and put back. */
const AFTER_LOST_BOARD = 30 * 24 * 60 * 60 * 1000;
/** A board that couldn't be read, as kept (`BoardFile`, `setAsideOwnFile`): the first, and the numbered ones after it. */
const SET_ASIDE_BOARD = /^board\.json(\.\d+)?\.unreadable$/;
/** The most kept boards looked at. */
const MOST_SET_ASIDE = 50;
/** How far links are followed: drafts read, and the most of one that's read. */
const MOST_FOLLOWED = 500;
const MOST_READ = 4 * 1024 * 1024;
/** The drafts shown, and every draft they lead to (`draftLinks.ts`), and so on, as far as `MOST_FOLLOWED`. */
async function reachable(
  root: string,
  folder: string,
  shown: Set<string>,
  existing: ReadonlySet<string>,
): Promise<Set<string>> {
  const kept = new Set(shown);
  const queue = [...shown];
  for (let read = 0; queue.length && read < MOST_FOLLOWED; read++) {
    const slug = queue.shift() as string;
    const html = await readOwnFile(root, path.join(folder, `${slug}.html`), MOST_READ).catch(() => null);
    const found = html ? linkedDrafts(html, slug, existing) : [];
    for (const linked of found) {
      if (kept.has(linked)) continue;
      kept.add(linked);
      queue.push(linked);
    }
  }
  return kept;
}

const readCanvasFile = (root: string, name: string) =>
  readOwnFile(root, canvasFile(root, name), MOST_READ).catch(() => null);

/** The boards set aside, by name. */
async function boardsSetAside(root: string): Promise<string[]> {
  const names = await listOwnFolder(root, path.dirname(canvasFile(root, 'board.json'))).catch(() => []);
  return names.filter((name) => SET_ASIDE_BOARD.test(name)).slice(0, MOST_SET_ASIDE);
}

/** When the last of them was set aside (its change time: a rename keeps the modified one), or null with none. */
async function lastSetAsideAt(root: string, names: string[]): Promise<number | null> {
  const stats = await Promise.all(names.map((name) => fs.lstat(canvasFile(root, name)).catch(() => null)));
  const times = stats.flatMap((stat) => (stat ? [stat.ctimeMs] : []));
  return times.length ? Math.max(...times) : null;
}

/**
 * The drafts that stay whatever their age: those the board's screens show, and those named anywhere in the board, the
 * comments file or a board set aside. Null when nothing may move at all.
 */
async function keptDrafts(root: string, board: unknown, now: number): Promise<Set<string> | null> {
  const parsed = parseBoard(board);
  if (!parsed) return null;
  const setAside = await boardsSetAside(root);
  const setAsideAt = await lastSetAsideAt(root, setAside);
  if (setAsideAt !== null && now - setAsideAt < AFTER_LOST_BOARD) return null;
  const kept = new Set(parsed.frames.map((f) => draftSlug(f.path)).filter((s) => s !== null));
  const texts = [JSON.stringify(board), await readCanvasFile(root, 'comments.json')];
  for (const name of setAside) texts.push(await readCanvasFile(root, name));
  for (const text of texts) for (const slug of mentionedDrafts(text ?? '')) kept.add(slug);
  return kept;
}

/** A draft's own file, unchanged since before `before`: not a link, nor anything else in the folder. */
async function stale(file: string, before: number): Promise<boolean> {
  const stat = await fs.lstat(file).catch(() => null);
  return !!stat?.isFile() && stat.mtimeMs <= before;
}

/** Move one draft aside under a name not yet taken there; throws when there's none. */
async function setAside(root: string, from: string, slug: string): Promise<void> {
  const dir = path.join(path.dirname(from), REMOVED);
  await makeOwnFolder(root, dir);
  for (let n = 1; n < 100; n++) {
    try {
      return await renameOwnFile(root, from, path.join(dir, n === 1 ? `${slug}.html` : `${slug}-${n}.html`));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
  throw new Error(`Every name for ${slug} in ${REMOVED} is taken.`);
}

/** Set aside the drafts unchanged for two weeks that no screen on `board` shows or links to. Returns their names. */
export async function tidyDrafts(root: string, board: unknown, now = Date.now()): Promise<string[]> {
  const onBoard = await keptDrafts(root, board, now);
  if (!onBoard) return [];
  const folder = path.join(root, DRAFT_FOLDER);
  const names = (await listOwnFolder(root, folder)).sort();
  const slugOf = (name: string) => (name.endsWith('.html') ? draftSlug(`${DRAFT_BASE}${name.slice(0, -5)}`) : null);
  const existing = new Set(names.map(slugOf).filter((s) => s !== null));
  const shown = await reachable(root, folder, onBoard, existing);
  const moved: string[] = [];
  for (const name of names) {
    const slug = slugOf(name);
    const file = path.join(folder, name);
    if (!slug || shown.has(slug) || !(await stale(file, now - TIDY_AFTER))) continue;
    try {
      await setAside(root, file, slug);
      moved.push(slug);
    } catch {
      // Left where it is: it's only tidying.
    }
  }
  return moved;
}
