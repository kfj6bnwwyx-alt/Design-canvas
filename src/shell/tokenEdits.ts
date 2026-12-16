// A design token's own value changed, kept in the edits list beside the element edits (SPEC.md, "Tokens"). It is one
// edit per token for the whole board: no screen, page or variant owns it, so it is never forked, held back for a
// version to be chosen, or dropped when one is. Its one change has the token's name as its `prop` and its values as
// `from` and `to`, the same CSS text everywhere, so the list, undo, saving and sending treat it as any other edit.

import { isThemeSelector, isTokenName, tokenElementId } from '../shared/tokens.ts';
import { changeKey, type EditContext, isTokenTracked, type TrackedEdit } from './edits.ts';
import { sameTokenValueExactly } from './tokenValues.ts';

/** A token going from the value the page has to another. */
export interface TokenChange {
  name: string;
  /** The theme whose declaration it is (`.dark`), when the page declares the token under one that was in force: another edit of the same token. */
  selector?: string;
  /** What Claude is told it was: the declaration's own text where the page could say (`var(--blue-500)`), else the computed value. */
  from: string;
  /** What the page computed it to when the edit began, when that is not `from`: the value that was on screen. */
  computed?: string;
  to: string;
  /** The project files that declare it, when known: where Claude changes it. */
  declaredIn?: string[];
  /** The media queries the page declares the token again under (another value at those widths), for Claude to know. */
  media?: string[];
  /**
   * Start from `from` even if the token has an edit: the page now declares what the last edit asked for (it was
   * verified), so that edit's `from` is no longer what is in source.
   */
  restart?: boolean;
}

/** Values compared as text with the spacing made even: `#fff` typed with a trailing space is the same value. */
export const sameText = (a: string, b: string): boolean =>
  a.trim().replace(/\s+/g, ' ') === b.trim().replace(/\s+/g, ' ');

/** The edit on this declaration of the token, the base one or a theme's, if there is one. */
export function tokenEdit(edits: readonly TrackedEdit[], name: string, selector?: string): TrackedEdit | undefined {
  return edits.find((t) => t.elementId === tokenElementId(name, selector));
}

/** The selectors of the themes the board has token edits in, each once: what a screen is asked to read whether or not its page is in the theme. */
export const themesEdited = (edits: readonly TrackedEdit[]): string[] => [
  ...new Set(edits.flatMap((t) => tokenScopeOf(t) ?? [])),
];

/** The token a tracked edit is about, or null for an element's. */
export const tokenNameOf = (t: TrackedEdit): string | null => t.edit.token?.name ?? null;

/** The theme whose declaration a tracked token edit changes, or undefined for the base declaration (and for an element's edit). */
export const tokenScopeOf = (t: TrackedEdit): string | undefined => t.edit.token?.selector;

/** The value a token edit shows in the screens. */
export function tokenValueOf(t: TrackedEdit): string | undefined {
  const name = tokenNameOf(t);
  return name === null ? undefined : t.values[changeKey(name, null)]?.to;
}

/** Every token edit on the board, in the order they were made. */
export const tokenEdits = (edits: readonly TrackedEdit[]): TrackedEdit[] => edits.filter(isTokenTracked);

/** What an edit's change started from: the token's declared text, and what it computed to. */
function startOf(existing: TrackedEdit | undefined, change: TokenChange): { from: string; computed?: string } {
  if (existing && !change.restart) {
    return { from: existing.edit.changes[0]?.from ?? change.from, computed: existing.edit.token?.computed };
  }
  return { from: change.from, computed: change.computed };
}

/**
 * The list with this token's edit made, moved on or dropped. The first `from` is kept however often the value changes,
 * so what the page had stays what Claude is told it was (unless `restart`: the page has taken the last edit since); a
 * change back to it, as declared or as computed, in the same notation or another (`rgb(255, 0, 0)` for `#ff0000`),
 * drops the edit. A name that isn't a token changes nothing.
 */
export function recordToken(edits: TrackedEdit[], change: TokenChange, ctx: EditContext): TrackedEdit[] {
  const { name, to, declaredIn, selector } = change;
  if (!isTokenName(name) || (selector !== undefined && !isThemeSelector(selector))) return edits;
  const elementId = tokenElementId(name, selector);
  const existing = tokenEdit(edits, name, selector);
  const widths = change.media ?? existing?.edit.token?.media;
  const { from, computed } = startOf(existing, change);
  if (sameTokenValueExactly(from, to) || (computed !== undefined && sameTokenValueExactly(computed, to))) {
    return edits.filter((t) => t !== existing);
  }
  const files = declaredIn ?? existing?.edit.token?.declaredIn;
  const next: TrackedEdit = {
    frameId: '',
    elementId,
    group: '',
    edit: {
      id: existing?.edit.id ?? ctx.idFor(elementId),
      framework: ctx.framework,
      css: ctx.css,
      token: {
        name,
        ...(selector ? { selector } : {}),
        ...(files?.length ? { declaredIn: files } : {}),
        ...(widths?.length ? { media: widths } : {}),
        ...(computed !== undefined && !sameText(computed, from) ? { computed } : {}),
      },
      changes: [{ prop: name, from, to }],
      status: 'pending',
    },
    values: { [changeKey(name, null)]: { from, to } },
  };
  return existing ? edits.map((t) => (t === existing ? next : t)) : [...edits, next];
}
