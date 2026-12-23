// How many elements are like each one Show similar has counted for, kept for the session so that an edit to it can say
// (`Edit.similar`), whether it's made with the outlines showing or after they've gone. By page and selector, as an edit
// names its element: the page's own id for it changes on every load.

import type { Edit } from '../shared/edit.ts';
import { pageKey } from '../shared/paths.ts';
import type { SimilarReach } from '../shared/similar.ts';

/** How many elements are remembered: the last counted. */
const KEPT = 100;

type Place = { page: string; selector: string };

export class SimilarReaches {
  private readonly known = new Map<string, SimilarReach>();

  note(at: Place, reach: SimilarReach): void {
    const key = keyOf(at);
    this.known.delete(key);
    this.known.set(key, reach);
    if (this.known.size > KEPT) this.known.delete(this.known.keys().next().value as string);
  }

  // An arrow function, so it can be handed on alone.
  readonly of = (at: Place): SimilarReach | undefined => this.known.get(keyOf(at));
}

const keyOf = ({ page, selector }: Place): string => `${pageKey(page)}\n${selector}`;

/** Edits on their way to Claude, each with the count as it was last taken. */
export const withReach = (edits: Edit[], of: SimilarReaches['of']): Edit[] =>
  edits.map((e) => {
    const similar = e.element && of(e.element);
    return e.element && similar ? { ...e, similar } : e;
  });

/** The shell's own. */
export const similarReaches = new SimilarReaches();
