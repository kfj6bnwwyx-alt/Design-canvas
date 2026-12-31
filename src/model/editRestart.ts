// An element edit that has been verified is in the source: what it asked for is now what the page has, so the next change
// to it starts from there and not from what it first found (SPEC.md, "Verification"). The same restart a token's edit
// makes (`restart` in tokenEdits.ts), told by the edit's own state (`isVerified` in editSending.ts) instead of a flag.
// Plain functions; `recordChange` and `originalValue` in edits.ts use them.

import type { Change, ElementEdit } from '../shared/edit.ts';
import type { Pair, PayloadPair, TrackedEdit } from './edits.ts';

/** What a verified edit left in the source for one change: the CSS value and the payload's own words for it. */
export interface Left {
  css: string;
  payload: string;
  /** The token it left the property on, which the next change's value then comes from. */
  token?: string;
}

/**
 * The edit as the source now has it: nothing left to change, no value to go back to but the page's own, and its element
 * told as the selection has it now, since the classes and markup it was found by are what the edit changed.
 */
export const startedOver = (t: TrackedEdit, element: Partial<ElementEdit['element']>): TrackedEdit => ({
  ...t,
  edit: { ...t.edit, element: { ...(t.edit as ElementEdit).element, ...element }, changes: [] } as TrackedEdit['edit'],
  values: {},
});

/** What the verified edit's change at `key` (`had` in the payload) left in the source, when it had one. */
export function leftBy(t: TrackedEdit, key: string, had: Change | undefined): Left | undefined {
  const value = t.values[key];
  const css = value?.to;
  if (css === undefined || !had) return undefined;
  // A value of several parts may still be on the token it came from in some of them (a radius's corners).
  const some = value.fromToken && css.includes(`var(${value.fromToken})`) ? value.fromToken : undefined;
  const token = had.token ?? some;
  return { css, payload: had.to, ...(token && { token }) };
}

/**
 * A change's two ends with the start taken from what a verified edit left, if it left something for this change: the
 * selection's snapshot may still show the page as it was before the edit, and the class it replaced is gone.
 */
export function startedAt(
  css: Pair,
  payload: PayloadPair,
  left: Left | undefined,
): { css: Pair; payload: PayloadPair } {
  if (!left) return { css, payload };
  const { fromToken: _, ...rest } = payload;
  return {
    css: { from: left.css, to: css.to },
    payload: { ...rest, from: left.payload, ...(left.token && { fromToken: left.token }) },
  };
}
