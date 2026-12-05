// Drafts nobody shows any more (SPEC.md, "Drafts"): a screen deleted from the board leaves its draft behind, on
// purpose, since undo can bring the screen back. As the canvas starts, a draft whose file is unchanged for 14 days and
// that is on no screen of the saved board, nor reachable by links from a draft that is (a landing page's checkout), is
// moved to `.canvas/drafts/.removed/`, never deleted, and named in what the canvas prints, so it can be moved back.
// Keeping a wanted draft matters more than tidiness, so nothing moves without a board the shell would read
// (`parseBoard`: none, a newer version's, or one with no screens), nor for a month after a saved board couldn't be read
// and was set aside; and a draft named anywhere in the board, the comments file or a set-aside board stays.

import fs from 'node:fs/promises';
import path from 'node:path';
import { DRAFT_BASE, DRAFT_FOLDER, draftSlug } from '../src/shared/drafts.ts';
import { parseBoard } from '../src/shell/boardParse.ts';
import { canvasFile, listOwnFolder, makeOwnFolder, readOwnFile, renameOwnFile } from './ownFile.ts';

/** How long a draft no screen shows stays where it is. */
export const TIDY_AFTER = 14 * 24 * 60 * 60 * 1000;
const REMOVED = '.removed';
/** How long after a saved board was set aside as unreadable nothing moves: it may yet be mended and put back. */
export const AFTER_LOST_BOARD = 30 * 24 * 60 * 60 * 1000;
/** Where a board that couldn't be read is kept (`BoardFile.load`, `setAsideOwnFile`). */
const SET_ASIDE_BOARD = 'board.json.unreadable';
/** A draft's address anywhere in some text, whatever shape the text is in. */
const DRAFT_MENTION = new RegExp(`${DRAFT_BASE.replace(/\//g, '\\/')}([a-z0-9-]+)`, 'g');
/** How far links are followed: drafts read, and the most of one that's read. */
const MOST_FOLLOWED = 500;
const MOST_READ = 4 * 1024 * 1024;
/** An address in a draft's markup, quoted or not. */
const ADDRESS = /\b(?:href|src|action|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

/**
 * The drafts a draft's markup links to, whether the address is whole, from the root or relative to it; and any draft
 * it names anywhere else (a `srcset`, a refresh, a script), escaped or not.
 */
export function linkedDrafts(html: string, slug: string): string[] {
  const base = `http://draft${DRAFT_BASE}${slug}`;
  const found = mentionedDrafts(unescaped(html));
  for (const m of html.matchAll(ADDRESS)) {
    try {
      const linked = draftSlug(new URL(m[1] ?? m[2] ?? m[3] ?? '', base).pathname);
      if (linked) found.push(linked);
    } catch {
      // Not an address.
    }
  }
  return found;
}

/** The drafts shown, and every draft they link to, and so on, as far as `MOST_FOLLOWED`. */
/**
 * The drafts in `existing` a draft's markup names as a quoted string or a path segment anywhere, a script's included
 * (`location.assign('checkout')`, `window.open("pricing")`): wider than its links, so a page reached only by script
 * isn't moved. Plain prose doesn't count.
 */
export function namedDrafts(html: string, existing: ReadonlySet<string>): string[] {
  const named = new Set<string>();
  for (const m of unescaped(html).matchAll(NAMED)) if (existing.has(m[1])) named.add(m[1]);
  return [...named];
}

/** A name between quotes, or a path segment: after a quote or `/`, before a quote, `/`, `?`, `#`, `.` or the end. */
const NAMED = /["'`/]([a-z0-9][a-z0-9-]*)(?=["'`/?#.]|$)/g;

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
    const found = html ? [...linkedDrafts(html, slug), ...namedDrafts(html, existing)] : [];
    for (const linked of found) {
      if (kept.has(linked)) continue;
      kept.add(linked);
      queue.push(linked);
    }
  }
  return kept;
}

/** `%2D` and the like read as what they stand for, so an escaped address is found too. */
function unescaped(text: string): string {
  return text.replace(/%[0-9a-f]{2}/gi, (c) => {
    try {
      return decodeURIComponent(c);
    } catch {
      return c;
    }
  });
}

/** Every draft an address in `text` names: a merge conflict or a half-written file still names them. */
export function mentionedDrafts(text: string): string[] {
  return [...text.matchAll(DRAFT_MENTION)].map((m) => draftSlug(`${DRAFT_BASE}${m[1]}`)).filter((s) => s !== null);
}

const readCanvasFile = (root: string, name: string) =>
  readOwnFile(root, canvasFile(root, name), MOST_READ).catch(() => null);

/** When a board that couldn't be read was set aside (its change time: a rename keeps the modified one), or null. */
async function boardSetAsideAt(root: string): Promise<number | null> {
  const stat = await fs.lstat(canvasFile(root, SET_ASIDE_BOARD)).catch(() => null);
  return stat ? stat.ctimeMs : null;
}

/**
 * The drafts that stay whatever their age: those the board's screens show, and those named anywhere in the board, the
 * comments file or a board set aside. Null when nothing may move at all.
 */
async function keptDrafts(root: string, board: unknown, now: number): Promise<Set<string> | null> {
  const parsed = parseBoard(board);
  if (!parsed) return null;
  const setAsideAt = await boardSetAsideAt(root);
  if (setAsideAt !== null && now - setAsideAt < AFTER_LOST_BOARD) return null;
  const kept = new Set(parsed.frames.map((f) => draftSlug(f.path)).filter((s) => s !== null));
  const texts = [JSON.stringify(board), await readCanvasFile(root, 'comments.json')];
  if (setAsideAt !== null) texts.push(await readCanvasFile(root, SET_ASIDE_BOARD));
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
