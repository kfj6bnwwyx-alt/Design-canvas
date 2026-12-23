// When a page's snapshot changed under live screens with no reload: a hot update that replaced parts of the page. The
// shell sees every snapshot a live screen sends, so it can tell a new one that differs from the last of the same page and
// width. The resting screens of the same page at other widths stand as older ones, and are woken to take a new one
// (resting.ts, `planRefresh`). A page that differs every time (a clock) marks it at most once in `GAP`.

import { pageKey } from '../shared/paths.ts';

/** The least time between two marks for one page, in ms. */
export const CHANGE_GAP = 5 * 60_000;

/** A fingerprint of a page's markup (its length and FNV-1a), so the last one needn't be kept. */
export function fingerprint(html: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < html.length; i++) h = Math.imul(h ^ html.charCodeAt(i), 0x01000193);
  return `${html.length}:${(h >>> 0).toString(36)}`;
}

export class SnapshotChanges {
  private readonly last = new Map<string, string>();
  private readonly marks = new Map<string, number>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly gap = CHANGE_GAP,
  ) {}

  /** A snapshot of `page` at `width` was sent. */
  note(page: string, width: number, html: string): void {
    const key = `${width}\n${pageKey(page)}`;
    const print = fingerprint(html);
    const before = this.last.get(key);
    this.last.set(key, print);
    if (before === undefined || before === print) return;
    const page_ = pageKey(page);
    const marked = this.marks.get(page_);
    if (marked === undefined || this.now() - marked >= this.gap) this.marks.set(page_, this.now());
  }

  /** The next one sent for `page` at `width` is compared with nothing: it was drawn differently on purpose. */
  forget(page: string, width: number): void {
    this.last.delete(`${width}\n${pageKey(page)}`);
  }

  /** When the page's snapshot last changed in some screen, or null. */
  at(page: string): number | null {
    return this.marks.get(pageKey(page)) ?? null;
  }
}
