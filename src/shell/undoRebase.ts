// Undo back past a verified edit that was changed again and sent (SPEC.md, "Verification"). The edit undo gives back is
// the first one, but the source holds what the later ones sent: so the first edit's changes go from what the source
// holds, not from what the page had before any. Undo's history never held what was sent; the edit undo leaves is one
// record, since it verified (`verified`: it is in the source as it stands), and what the same edit left there as it
// verified before, in changes it has since let go of, is the other (sourceLedger.ts). Plain functions;
// `useBoardHistory` asks as undo restores a list.

import type { Change, TokenEdit } from '../shared/edit.ts';
import type { Left } from './editRestart.ts';
import { changeKey, isTokenTracked, type TrackedEdit } from './edits.ts';
import { allLeftBy, type SourceLedger } from './sourceLedger.ts';
import { sameCssValue, sameTokenValueExactly } from './tokenValues.ts';

const keyOf = (c: Change) => changeKey(c.prop, c.media);

/** The change as it reads from what the source holds. */
function rebaseChange(c: Change, left: Left): Change {
  const { fromToken: _, ...rest } = c;
  return { ...rest, from: left.payload, ...(left.token && { fromToken: left.token }) };
}

/** An element's edit with each change the source is known to hold a value for going from it; one back at it is dropped. */
function rebaseElement(t: TrackedEdit, lefts: Map<string, Left>): TrackedEdit | null {
  const values = { ...t.values };
  const changes = t.edit.changes.flatMap((c) => {
    const left = lefts.get(keyOf(c));
    const mine = values[keyOf(c)];
    if (!left || !mine) return [c];
    if (sameCssValue(left.css, mine.to)) {
      delete values[keyOf(c)];
      return [];
    }
    values[keyOf(c)] = { from: left.css, to: mine.to, ...(left.token && { fromToken: left.token }) };
    return [rebaseChange(c, left)];
  });
  if (!changes.length) return null;
  const touched = changes.length !== t.edit.changes.length || changes.some((c, i) => c !== t.edit.changes[i]);
  return touched ? { ...t, edit: { ...t.edit, changes } as TrackedEdit['edit'], values } : t;
}

/** A token's edit, going from the declaration the source holds; null when that is what it asks for. */
function rebaseToken(t: TrackedEdit, lefts: Map<string, Left>): TrackedEdit | null {
  const [change] = t.edit.changes;
  const left = change && lefts.get(keyOf(change));
  if (!left) return t;
  if (sameTokenValueExactly(left.css, change.to)) return null;
  // What the old start computed to says nothing of the new one.
  const { computed: _, ...token } = (t.edit as TokenEdit).token;
  return {
    ...t,
    edit: { ...t.edit, token, changes: [{ ...change, from: left.css }] } as TrackedEdit['edit'],
    values: { [keyOf(change)]: { from: left.css, to: change.to } },
  };
}

/**
 * The list undo (or redo) restores, with each edit that the state being left had verified re-based on what the source
 * holds: its changes start from there, and are dropped if they go back to it. A change the source was never seen to
 * hold (taken back before it was sent) is as it was, and so is an edit the left state doesn't have. The list itself
 * when nothing needed it, so a caller can tell.
 */
export function rebaseUndone(
  to: TrackedEdit[],
  from: TrackedEdit[],
  verified: (t: TrackedEdit) => boolean,
  ledger: SourceLedger = new Map(),
): TrackedEdit[] {
  const rebased = to.flatMap((t) => {
    const was = from.find((f) => f !== t && f.edit.id === t.edit.id);
    if (!was || !verified(was) || was.edit.changes === t.edit.changes) return [t];
    const lefts = new Map([...(ledger.get(t.edit.id) ?? []), ...allLeftBy(was)]);
    return (isTokenTracked(t) ? rebaseToken(t, lefts) : rebaseElement(t, lefts)) ?? [];
  });
  const unchanged = rebased.length === to.length && rebased.every((t, i) => t === to[i]);
  return unchanged ? to : rebased;
}
