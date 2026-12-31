// Putting an edit whose element can't be found again on one the person picked (inspector/candidates.ts). Nothing here
// picks: an edit moves only when a button naming the element is pressed.

import { samePage } from '../shared/paths.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import type { EditPages } from './editPages.ts';
import { described, onPage, type TrackedEdit } from './edits.ts';

/** The matches that can take this edit: not an element another edit of its group is already on. */
export function offerable(
  edits: TrackedEdit[],
  t: TrackedEdit,
  found: ElementSnapshot[],
  pages?: EditPages,
): ElementSnapshot[] {
  const taken = (el: ElementSnapshot) =>
    edits.some(
      (other) =>
        other !== t &&
        other.group === t.group &&
        onPage(other, el.page, pages) &&
        other.edit.element?.selector === el.selector,
    );
  return found.filter((el) => !taken(el));
}

/** The edit moved to `el`: the same changes under the same id, told apart from what was sent by its element. */
export function reanchored(t: TrackedEdit, el: ElementSnapshot, frameId: string): TrackedEdit {
  const old = t.edit.element;
  if (!old || !samePage(old.page, el.page)) return t;
  const { inLayer: _, ...rest } = t;
  // What was known of its component was the old element's: it is asked again of this one (useReanchor.ts).
  const { componentReach: dropped, ...edit } = t.edit;
  return {
    ...rest,
    frameId,
    elementId: el.id,
    ...(dropped && { reachDropped: true as const }),
    ...(el.inLayer && { inLayer: true as const }),
    edit: { ...edit, element: { ...old, ...described(el) } },
  };
}
