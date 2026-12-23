// What the source was seen to hold: each time an edit verifies, the values it left there. The server keeps an edit only
// as it was last sent, and an edit changed after it verified lets go of its other changes (editRestart.ts), so by the
// time undo gives back a step from before, this is the only record of them (undoRebase.ts). For the session, as undo is.

import { type Left, leftBy } from './editRestart.ts';
import { changeKey, type TrackedEdit } from './edits.ts';

/** By edit id, then by `changeKey`. */
export type SourceLedger = Map<string, Map<string, Left>>;

/** What one verified edit left in the source, by `changeKey`. */
export function allLeftBy(t: TrackedEdit): Map<string, Left> {
  const out = new Map<string, Left>();
  for (const c of t.edit.changes) {
    const key = changeKey(c.prop, c.media);
    const left = leftBy(t, key, c);
    if (left) out.set(key, left);
  }
  return out;
}

/** Add what each verified edit left to the ledger, over what the same edit left before. */
export function noteVerified(
  ledger: SourceLedger,
  edits: readonly TrackedEdit[],
  verified: (t: TrackedEdit) => boolean,
): void {
  for (const t of edits) {
    if (verified(t)) ledger.set(t.edit.id, new Map([...(ledger.get(t.edit.id) ?? []), ...allLeftBy(t)]));
  }
}
