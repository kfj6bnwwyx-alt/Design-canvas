// Show similar when its element goes (SPEC.md, "Show similar"), with a page load or because the app drew it afresh: the
// selection is kept while the page finds the element again (`select-anchored`), and the pick that answers carries the
// counts over to it.

import type { ShellMessage } from '../shared/protocol.ts';
import type { ElementSelection, Selection } from './selection.ts';
import type { SimilarCounts } from './similarCounts.ts';

/**
 * A screen's page has loaded. If Show similar looks from an element in it, what to tell the page so it's found again;
 * the selection is then kept until it is. Null otherwise.
 */
export function followAcrossLoad(
  counts: SimilarCounts,
  selection: Selection | null,
  frameId: string,
): ShellMessage | null {
  const subject = counts.subject();
  if (selection?.kind !== 'element' || selection.frameId !== frameId || subject?.elementId !== selection.el.id)
    return null;
  counts.follow(frameId);
  const { selector, text, html } = selection.el;
  return { type: 'select-anchored', selector, text, html };
}

/**
 * The app took the selected element out of a page that stays. If Show similar looks from it, what to tell the page so
 * the one put in its place is found, as after a load; null otherwise.
 */
export function followReplaced(
  counts: SimilarCounts,
  selection: Selection | null,
  frameId: string,
): ShellMessage | null {
  const find = followAcrossLoad(counts, selection, frameId);
  return find?.type === 'select-anchored' ? { ...find, replaced: true } : null;
}

/**
 * The pick a screen made while its element was being looked for again (not a click: a click says the mode it was made
 * in, or is a row picked in the element tree). Returns what every screen (`all`) or only this one is now to be asked, or null if this isn't that pick.
 */
export function followedPick(
  counts: SimilarCounts,
  picked: ElementSelection,
  clicked: boolean,
): { all: boolean } | null {
  if (clicked || counts.following() !== picked.frameId) return null;
  return { all: counts.rebind(picked) };
}
