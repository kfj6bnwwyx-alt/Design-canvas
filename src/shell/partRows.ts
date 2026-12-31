// The tokens the page declares on part of itself, as the panel lists them: to be read, apart from the rows a change
// or a field takes (src/shared/partTokens.ts).

import { parseColor } from '../model/colors.ts';
import { MAX_PARTS, type PartReport, type PartToken } from '../shared/partTokens.ts';

export const NO_PARTS: PartReport = { list: [], more: false };

/** More than this many and the list starts closed: a component library declares dozens, and the page's own come first. */
const OPEN_UP_TO = 12;

/** The screens' declarations as one list. Pages that make different values of one declaration leave only its text. */
export function mergeParts(reports: readonly PartReport[]): PartReport {
  const seen = new Map<string, PartToken>();
  for (const t of reports.flatMap((r) => r.list)) {
    const key = partKey(t);
    const first = seen.get(key);
    if (!first) seen.set(key, t);
    else if (first.value !== t.value) seen.set(key, { selector: t.selector, name: t.name, declared: t.declared });
  }
  return { list: [...seen.values()], more: reports.some((r) => r.more) };
}

export const partKey = (t: PartToken): string => `${t.selector}\n${t.name}\n${t.declared}`;

/** Those whose selector, name or value holds every word typed. */
export function searchParts(list: readonly PartToken[], query: string): PartToken[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((t) => {
    const text = `${t.selector} ${t.name} ${t.declared} ${t.value ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Whether the list shows its rows without being asked: a short one, or one being searched. */
export const startsOpen = (count: number, query: string): boolean => count <= OPEN_UP_TO || query.trim() !== '';

/** The colour to paint beside one, when it is a colour. */
export function paintOf(t: PartToken): string | undefined {
  const shown = t.value ?? t.declared;
  return t.color ?? (parseColor(shown) ? shown : undefined);
}

/** What the list says when there was more than one read looks at; nothing when it has them all. */
export const moreNotice = (more: boolean): string =>
  more ? `The page declares more of these than one read looks at (${MAX_PARTS}), so some aren’t listed.` : '';
