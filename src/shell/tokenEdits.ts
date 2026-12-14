// A design token's own value changed, kept in the edits list beside the element edits (SPEC.md, "Tokens"). It is one
// edit per token for the whole board: no screen, page or variant owns it, so it is never forked, held back for a
// version to be chosen, or dropped when one is. Its one change has the token's name as its `prop` and its values as
// `from` and `to`, the same CSS text everywhere, so the list, undo, saving and sending treat it as any other edit.

import { isTokenName, tokenElementId } from '../shared/tokens.ts';
import { changeKey, type EditContext, isTokenTracked, type TrackedEdit } from './edits.ts';

/** A token going from the value the page has to another. */
export interface TokenChange {
  name: string;
  /** What the page computes it to now, before any edit of ours. */
  from: string;
  to: string;
  /** The project files that declare it, when known: where Claude changes it. */
  declaredIn?: string[];
}

/** Values compared as text with the spacing made even: `#fff` typed with a trailing space is the same value. */
export const sameText = (a: string, b: string): boolean =>
  a.trim().replace(/\s+/g, ' ') === b.trim().replace(/\s+/g, ' ');

/** The edit on this token, if there is one. */
export function tokenEdit(edits: readonly TrackedEdit[], name: string): TrackedEdit | undefined {
  return edits.find((t) => t.elementId === tokenElementId(name));
}

/** The token a tracked edit is about, or null for an element's. */
export const tokenNameOf = (t: TrackedEdit): string | null => t.edit.token?.name ?? null;

/** The value a token edit shows in the screens. */
export function tokenValueOf(t: TrackedEdit): string | undefined {
  const name = tokenNameOf(t);
  return name === null ? undefined : t.values[changeKey(name, null)]?.to;
}

/** Every token edit on the board, in the order they were made. */
export const tokenEdits = (edits: readonly TrackedEdit[]): TrackedEdit[] => edits.filter(isTokenTracked);

/**
 * The list with this token's edit made, moved on or dropped. The first `from` is kept however often the value changes,
 * so what the page had stays what Claude is told it was; a change back to it drops the edit. A name that isn't a token
 * changes nothing.
 */
export function recordToken(edits: TrackedEdit[], change: TokenChange, ctx: EditContext): TrackedEdit[] {
  const { name, to, declaredIn } = change;
  if (!isTokenName(name)) return edits;
  const elementId = tokenElementId(name);
  const existing = tokenEdit(edits, name);
  const from = existing?.edit.changes[0]?.from ?? change.from;
  if (sameText(from, to)) return edits.filter((t) => t !== existing);
  const files = declaredIn ?? existing?.edit.token?.declaredIn;
  const next: TrackedEdit = {
    frameId: '',
    elementId,
    group: '',
    edit: {
      id: existing?.edit.id ?? ctx.idFor(elementId),
      framework: ctx.framework,
      css: ctx.css,
      token: { name, ...(files?.length ? { declaredIn: files } : {}) },
      changes: [{ prop: name, from, to }],
      status: 'pending',
    },
    values: { [changeKey(name, null)]: { from, to } },
  };
  return existing ? edits.map((t) => (t === existing ? next : t)) : [...edits, next];
}
