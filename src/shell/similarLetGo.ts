// Show similar turned off because the element it looked from went and wasn't found again (SPEC.md, "Show similar"):
// what is said of it, and picking it again. Only view state: never saved, no step of undo's. Plain functions; the state
// is useSimilarLetGo.ts's.

import { samePage } from '../shared/paths.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { elementLabel, shownText, tagOf } from './names.ts';
import type { ElementSelection, Selection } from './selection.ts';
import type { Subject } from './similarCounts.ts';

/** What the likely matches came to. `choose` waits for a click; `silent` is a page that didn't answer. */
export type Looked = { state: 'none' } | { state: 'silent' } | { state: 'choose'; matches: ElementSnapshot[] };

export interface LetGo {
  frameId: string;
  /** What the element was, to find it by. */
  el: Pick<ElementSnapshot, 'page' | 'selector' | 'text' | 'html'>;
  name: string;
  /** What the last *Pick it again* found, if it didn't pick. */
  looked?: Looked;
  /** The selector asked for, until the page selects it. */
  picking?: string;
}

/** What to say of an element given up on, if it is the one that is selected and Show similar looked from. */
export function letGoOf(frameId: string, selected: Selection | null, subject: Subject | null): LetGo | null {
  if (selected?.kind !== 'element' || selected.frameId !== frameId || subject?.elementId !== selected.el.id)
    return null;
  const { page, selector, text, html, classes } = selected.el;
  const name = elementLabel(shownText(selected.el), tagOf(html), classes);
  return { frameId, el: { page, selector, text, html }, name };
}

/** Whether the screen is still on the page the element was on: elsewhere, nothing there is it. */
export const onItsPage = (letGo: LetGo, path: string): boolean => samePage(path, letGo.el.page);

/** What the page's answer means: the one likely match to select, or what to say instead. */
export function outcomeOf(found: ElementSnapshot[] | null): { pick: ElementSnapshot } | { looked: Looked } {
  if (!found) return { looked: { state: 'silent' } };
  const [first, second] = found;
  if (!first) return { looked: { state: 'none' } };
  return second ? { looked: { state: 'choose', matches: found } } : { pick: first };
}

/** Whether what is now selected is what *Pick it again* asked for. */
export const isPicked = (letGo: LetGo, selected: ElementSelection | null): selected is ElementSelection =>
  selected !== null && selected.frameId === letGo.frameId && selected.el.selector === letGo.picking;
