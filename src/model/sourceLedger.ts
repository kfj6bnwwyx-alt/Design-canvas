// What the source was seen to hold: each time an edit verifies, the values it left there, with what each was before the
// first of them. The server keeps an edit only as it was last sent, and an edit changed after it verified lets go of its
// other changes (editRestart.ts), so by the time undo gives back a step from before, this is the only record of them
// (undoRebase.ts). For the session, as undo is.

import type { Change } from '../shared/edit.ts';
import { type Left, leftBy } from './editRestart.ts';
import { changeKey, type TrackedEdit } from './edits.ts';

/** One property the source holds a value for because of an edit, and what it held before any. */
export interface Source extends Left {
  change: Pick<Change, 'prop' | 'breakpoint' | 'media'>;
  origin: Left;
}

/** By `changeKey`. */
export type Sources = Map<string, Source>;

/** By edit id. */
export type SourceLedger = Map<string, Sources>;

function originOf(t: TrackedEdit, key: string, c: Change): Left {
  return { css: t.values[key].from, payload: c.from, ...(c.fromToken && { token: c.fromToken }) };
}

/** `before` with what one edit in the source left, by `changeKey`; the first value before it is kept. */
export function withSources(t: TrackedEdit, before: Sources = new Map()): Sources {
  const out = new Map(before);
  for (const c of t.edit.changes) {
    const key = changeKey(c.prop, c.media);
    const left = leftBy(t, key, c);
    if (!left) continue;
    const { prop, breakpoint, media } = c;
    const change = { prop, ...(media && { media }), ...(breakpoint && { breakpoint }) };
    out.set(key, { ...left, change, origin: before.get(key)?.origin ?? originOf(t, key, c) });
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
    if (verified(t)) ledger.set(t.edit.id, withSources(t, ledger.get(t.edit.id)));
  }
}
