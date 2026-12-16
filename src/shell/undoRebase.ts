// Undo back past a verified edit that was changed again and sent (SPEC.md, "Verification"). The edit undo gives back is
// the first one, but the source holds what the second one sent: so the first edit's changes go from what the source
// holds, not from what the page had before either. Undo's history never held what was sent; the edit undo leaves is
// that record, since it is the one that verified (`verified`: it is in the source as it stands). Plain functions;
// `useBoardHistory` asks as undo restores a list.

import type { Change } from '../shared/edit.ts';
import { changeKey, type TrackedEdit } from './edits.ts';
import { sameCssValue } from './tokenValues.ts';

const keyOf = (c: Change) => changeKey(c.prop, c.media);

/** The change as it reads from what the source holds, `left` being the verified change that put it there. */
function rebaseChange(c: Change, left: Change): Change {
  const { fromToken: _, ...rest } = c;
  return { ...rest, from: left.to, ...(left.token && { fromToken: left.token }) };
}

/** The edit with each change `left` names going from what the source holds; a change back at that is dropped. */
function rebaseEdit(t: TrackedEdit, left: TrackedEdit): TrackedEdit {
  const lefts = new Map(left.edit.changes.map((c) => [keyOf(c), c]));
  const values = { ...t.values };
  const changes = t.edit.changes.flatMap((c) => {
    const had = lefts.get(keyOf(c));
    const held = left.values[keyOf(c)];
    const mine = values[keyOf(c)];
    if (!had || !held || !mine) return [c];
    if (sameCssValue(held.to, mine.to)) {
      delete values[keyOf(c)];
      return [];
    }
    values[keyOf(c)] = { from: held.to, to: mine.to, ...(had.token && { fromToken: had.token }) };
    return [rebaseChange(c, had)];
  });
  const touched = changes.length !== t.edit.changes.length || changes.some((c, i) => c !== t.edit.changes[i]);
  return touched ? { ...t, edit: { ...t.edit, changes } as TrackedEdit['edit'], values } : t;
}

/**
 * The list undo (or redo) restores, with each element edit that the state being left had verified re-based on it: its
 * changes of the props the verified edit changed start from what that left in the source, and are dropped if they go
 * back to it. The list itself when nothing needed it, so a caller can tell. Token edits and edits the left state doesn't
 * have are as they were.
 */
export function rebaseUndone(
  to: TrackedEdit[],
  from: TrackedEdit[],
  verified: (t: TrackedEdit) => boolean,
): TrackedEdit[] {
  const left = (t: TrackedEdit) => from.find((f) => f !== t && f.edit.id === t.edit.id && !f.edit.token);
  const rebased = to.flatMap((t) => {
    const was = t.edit.token ? undefined : left(t);
    if (!was || !verified(was) || was.edit.changes === t.edit.changes) return [t];
    const next = rebaseEdit(t, was);
    return next.edit.changes.length ? [next] : [];
  });
  const unchanged = rebased.length === to.length && rebased.every((t, i) => t === to[i]);
  return unchanged ? to : rebased;
}
