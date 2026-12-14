// Which tokens each page has been seen to declare, so that a token edit is checked only where it could be: a screen
// whose page never reported the token (a draft with its own CSS, a deployed page, a stylesheet it can't read) has
// nothing to compare, and is not told it failed.

import { pageKey } from '../shared/paths.ts';

/** The names each page has reported, kept for as long as the board is open: a token Claude then renames is still known to have been there. */
export class TokenMemory {
  private readonly seen = new Map<string, Set<string>>();

  /** Remember what a page reported. Whether any of it was new. */
  note(path: string, names: readonly string[]): boolean {
    const key = pageKey(path);
    const known = this.seen.get(key) ?? new Set<string>();
    const before = known.size;
    for (const name of names) known.add(name);
    this.seen.set(key, known);
    return known.size > before;
  }

  /** Whether the page has been seen to declare the token. */
  has(path: string, name: string): boolean {
    return this.seen.get(pageKey(path))?.has(name) ?? false;
  }
}
