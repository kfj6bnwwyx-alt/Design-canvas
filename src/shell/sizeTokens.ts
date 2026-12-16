// The size tokens a number field offers: put in order of size, and found by what is typed into the menu's search.
// Plain functions, so the menu only composes them.

import type { TokenChoice } from './tokenRows.ts';

/** A size token's value in px (a `rem` or `em` as 16 px), or null for what can't be read as one length or number. */
export function sizeOf(value: string): number | null {
  const m = /^(-?(?:\d+\.?\d*|\.\d+))(px|rem|em|%)?$/i.exec(value.trim());
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  const unit = (m[2] ?? '').toLowerCase();
  return unit === 'rem' || unit === 'em' ? n * 16 : n;
}

/** The choices from smallest to largest; a value that can't be read as a size goes last, in the order it came. */
export function bySize(choices: readonly TokenChoice[]): TokenChoice[] {
  const sized = choices.map((c, i) => ({ c, i, n: sizeOf(c.value) }));
  sized.sort((a, b) => {
    if (a.n === null || b.n === null) return a.n === b.n ? a.i - b.i : a.n === null ? 1 : -1;
    return a.n - b.n || a.i - b.i;
  });
  return sized.map((s) => s.c);
}

/** The choices whose name or value has every word of the query in it, ignoring case and the dashes a name starts with. */
export function matching(choices: readonly TokenChoice[], query: string): TokenChoice[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...choices];
  return choices.filter((c) => {
    const text = `${c.name.replace(/^--/, '')} ${c.value}`.toLowerCase();
    return words.every((w) => text.includes(w.replace(/^--/, '')));
  });
}

/** Past this many tokens the menu has a search field. */
export const SEARCH_FROM = 8;
