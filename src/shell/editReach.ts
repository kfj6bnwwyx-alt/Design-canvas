// The choice an element edit carries of how far it goes (`Edit.componentReach`). It is the element's: every edit of the
// same element has the same. Plain functions over the list, which give the same list back where nothing changes.

import type { ComponentReach } from '../shared/edit.ts';
import { samePage } from '../shared/paths.ts';
import type { TrackedEdit } from './edits.ts';

/** Whether two edits are on the same element: the page's own id for it, or its selector on one page. */
function sameElement(a: TrackedEdit, b: TrackedEdit): boolean {
  if (a.elementId === b.elementId) return true;
  const [mine, other] = [a.edit.element, b.edit.element];
  return !!mine && !!other && mine.selector === other.selector && samePage(mine.page, other.page);
}

/** The list with each of these edits' `componentReach` as `next` gives it; the same list where none differs. */
function reshaped(
  edits: TrackedEdit[],
  pick: (t: TrackedEdit) => boolean,
  next: (had: ComponentReach | undefined) => ComponentReach | undefined,
  /** Where the element is written now, where the page says; else it stays as the edit has it. */
  source?: string | null,
): TrackedEdit[] {
  let changed = false;
  const out = edits.map((t) => {
    if (!t.edit.element || !pick(t)) return t;
    const to = next(t.edit.componentReach);
    const at = source ?? t.edit.element.source;
    if (at === t.edit.element.source && JSON.stringify(to) === JSON.stringify(t.edit.componentReach)) return t;
    changed = true;
    return { ...t, edit: { ...t.edit, element: { ...t.edit.element, source: at }, componentReach: to } };
  });
  return changed ? out : edits;
}

/**
 * Take every edit of the element `elementId` is edited on to `every` or `one`. One made before the component was known
 * is given it, `subject`, with the choice.
 */
export function setReach(
  edits: TrackedEdit[],
  elementId: string,
  reach: ComponentReach['reach'],
  subject?: Omit<ComponentReach, 'reach'>,
): TrackedEdit[] {
  const named = edits.find((t) => t.elementId === elementId);
  if (!named) return edits;
  return reshaped(
    edits,
    (t) => sameElement(t, named),
    (had) => {
      const known = had ?? subject;
      return known && { ...known, reach };
    },
  );
}

/**
 * What is now known of the component, put on the element's edits that `open` allows (those nobody has in hand): its name
 * and place, where it is used, and where the element is written (`source`), since the code moves under an edit. A choice already on an edit stays.
 */
export function stampReach(
  edits: TrackedEdit[],
  elementId: string,
  said: ComponentReach,
  open: (t: TrackedEdit) => boolean,
  source?: string | null,
): TrackedEdit[] {
  return reshaped(
    edits,
    (t) => t.elementId === elementId && open(t),
    (had) => ({ ...said, reach: had?.reach ?? said.reach }),
    source,
  );
}
