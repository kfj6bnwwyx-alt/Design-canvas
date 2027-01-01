import { draftSlug } from '../shared/drafts.ts';
import type { Board } from './board.ts';

/**
 * The screens another tab took from a draft to another page or back (a promoted draft, or that undone), which a tab
 * taking its board has to load: nothing in the page they still show would take them there. A move between two pages of
 * the app is left to the page, which may send itself elsewhere in each tab.
 */
export const draftSwaps = (from: Board, to: Board) =>
  to.frames.filter((f) => {
    const was = from.frames.find((old) => old.id === f.id);
    return !!was && draftSlug(was.path) !== draftSlug(f.path);
  });
