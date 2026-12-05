// Drafts nobody shows any more (SPEC.md, "Drafts"): a screen deleted from the board leaves its draft behind, on
// purpose, since undo can bring the screen back. As the canvas starts, a draft whose file is unchanged for 14 days and
// that is on no screen of the saved board, nor reachable by links from a draft that is (a landing page's checkout), is
// moved to `.canvas/drafts/.removed/`, never deleted, and named in what the canvas prints, so it can be moved back.
// With no saved board to go by, nothing moves.

import fs from 'node:fs/promises';
import path from 'node:path';
import { DRAFT_BASE, DRAFT_FOLDER, draftSlug } from '../src/shared/drafts.ts';
import { listOwnFolder, makeOwnFolder, readOwnFile, renameOwnFile } from './ownFile.ts';

/** How long a draft no screen shows stays where it is. */
export const TIDY_AFTER = 14 * 24 * 60 * 60 * 1000;
const REMOVED = '.removed';
/** How far links are followed: drafts read, and the most of one that's read. */
const MOST_FOLLOWED = 500;
const MOST_READ = 4 * 1024 * 1024;
/** An address in a draft's markup, quoted or not. */
const ADDRESS = /\b(?:href|src|action|formaction)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;

/** The drafts a draft's markup links to, whether the address is whole, from the root or relative to it. */
export function linkedDrafts(html: string, slug: string): string[] {
  const base = `http://draft${DRAFT_BASE}${slug}`;
  const found: string[] = [];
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
async function reachable(root: string, folder: string, shown: Set<string>): Promise<Set<string>> {
  const kept = new Set(shown);
  const queue = [...shown];
  for (let read = 0; queue.length && read < MOST_FOLLOWED; read++) {
    const slug = queue.shift() as string;
    const html = await readOwnFile(root, path.join(folder, `${slug}.html`), MOST_READ).catch(() => null);
    for (const linked of html ? linkedDrafts(html, slug) : []) {
      if (kept.has(linked)) continue;
      kept.add(linked);
      queue.push(linked);
    }
  }
  return kept;
}

/** The drafts a saved board's screens show, or null when there's no board to go by. */
function draftsOnBoard(board: unknown): Set<string> | null {
  const frames = (board as { frames?: unknown } | null)?.frames;
  if (!Array.isArray(frames)) return null;
  const slugs = new Set<string>();
  for (const f of frames as { path?: unknown }[]) {
    const slug = typeof f?.path === 'string' ? draftSlug(f.path) : null;
    if (slug) slugs.add(slug);
  }
  return slugs;
}

/** A draft's own file, unchanged since before `before`: not a link, nor anything else in the folder. */
async function stale(file: string, before: number): Promise<boolean> {
  const stat = await fs.lstat(file).catch(() => null);
  return !!stat?.isFile() && stat.mtimeMs <= before;
}

/** Move one draft aside under a name not yet taken there. */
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
}

/** Set aside the drafts unchanged for two weeks that no screen on `board` shows or links to. Returns their names. */
export async function tidyDrafts(root: string, board: unknown, now = Date.now()): Promise<string[]> {
  const onBoard = draftsOnBoard(board);
  if (!onBoard) return [];
  const folder = path.join(root, DRAFT_FOLDER);
  const shown = await reachable(root, folder, onBoard);
  const moved: string[] = [];
  for (const name of (await listOwnFolder(root, folder)).sort()) {
    const slug = name.endsWith('.html') ? draftSlug(`${DRAFT_BASE}${name.slice(0, -5)}`) : null;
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
