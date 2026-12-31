// Which tokens each page has been seen to declare, so that a token edit is checked only where it could be: a screen
// whose page never reported the token (a draft with its own CSS, a deployed page, a stylesheet it can't read) has
// nothing to compare, and is not told it failed.

import { pageKey } from '../shared/paths.ts';

/** The names each page has reported, kept for as long as the board is open: a token Claude then renames is still known to have been there. */
export class TokenMemory {
  private readonly seen = new Map<string, Set<string>>();
  private readonly mute = new Set<string>();
  /** The pages whose last read left tokens out, so a name not seen there says nothing. */
  private readonly cut = new Set<string>();

  /**
   * Remember what a page reported, and whether its list was cut. Whether any of it was new, a page's first report
   * included, even an empty one.
   */
  note(path: string, names: readonly string[], cut = false): boolean {
    const key = pageKey(path);
    const changed = this.cut.has(key) !== cut;
    if (cut) this.cut.add(key);
    else this.cut.delete(key);
    const first = !this.seen.has(key);
    const known = this.seen.get(key) ?? new Set<string>();
    const before = known.size;
    for (const name of names) known.add(name);
    this.seen.set(key, known);
    return first || changed || known.size > before;
  }

  /** Whether the page has reported its tokens at all, so that a token missing from it is known to be missing. */
  knows(path: string): boolean {
    return this.seen.has(pageKey(path));
  }

  /**
   * Remember that a page was asked for its tokens and never answered (it was reloading, or its inspector is gone). It
   * names no token and is not taken for a page that declares none: only that it has had its say. Whether it was new.
   */
  silent(path: string): boolean {
    const key = pageKey(path);
    if (this.mute.has(key)) return false;
    this.mute.add(key);
    return true;
  }

  /** Whether the page has answered a read or been asked and not answered, so that waiting on it any longer would be waiting for nothing. */
  heard(path: string): boolean {
    return this.knows(path) || this.mute.has(pageKey(path));
  }

  /** Whether the page has been seen to declare the token. */
  has(path: string, name: string): boolean {
    return this.seen.get(pageKey(path))?.has(name) ?? false;
  }

  /** Whether the page may declare the token: seen to, or the page not read, or not read whole. */
  declares(path: string, name: string): boolean {
    return !this.knows(path) || this.cut.has(pageKey(path)) || this.has(path, name);
  }
}
