// How many elements are like each one Show similar has counted for, kept for the session so that an edit to it can say
// (`Edit.similar`), whether it's made with the outlines showing or after they've gone. By page and selector, as an edit
// names its element: the page's own id for it changes on every load. A param route is one page.

import { type EditPages, NO_ROUTES } from '../model/editPages.ts';
import type { Edit } from '../shared/edit.ts';
import { samePage } from '../shared/paths.ts';
import type { SimilarReach } from '../shared/similar.ts';

/** How many elements are remembered: the last counted. */
const KEPT = 100;

type Place = { page: string; selector: string };

export class SimilarReaches {
  /** The last counted at the end. */
  private known: { at: Place; reach: SimilarReach }[] = [];

  note({ page, selector }: Place, reach: SimilarReach): void {
    const others = this.known.filter(({ at }) => at.selector !== selector || !samePage(at.page, page));
    this.known = [...others, { at: { page, selector }, reach }].slice(-KEPT);
  }

  /** The count last taken for an element, on its page or another address of its param route. */
  of({ page, selector }: Place, pages: EditPages = NO_ROUTES): SimilarReach | undefined {
    return this.known.findLast(({ at }) => at.selector === selector && pages.same(at.page, page))?.reach;
  }
}

/** Edits on their way to Claude, each with the count as it was last taken. */
export const withReach = (edits: Edit[], of: (at: Place) => SimilarReach | undefined): Edit[] =>
  edits.map((e) => {
    const similar = e.element && of(e.element);
    return e.element && similar ? { ...e, similar } : e;
  });

/** The shell's own. */
export const similarReaches = new SimilarReaches();
