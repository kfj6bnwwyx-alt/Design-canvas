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
  /** The project doesn't declare it yet; `from` is then empty. */
  added?: true;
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

/** Still one to add while its edit goes on; once that is in the source (`restart`) it is a token like any other. */
const stillAdded = (existing: TrackedEdit | undefined, change: TokenChange): true | undefined =>
  change.restart ? change.added : (existing?.edit.token?.added ?? change.added);

/** What an edit says of its token besides the name, leaving out what there is nothing to say of. */
function targetOf(change: TokenChange, existing: TrackedEdit | undefined, from: string, computed?: string) {
  const { name, selector } = change;
  const files = change.declaredIn ?? existing?.edit.token?.declaredIn;
  const widths = change.media ?? existing?.edit.token?.media;
  const added = stillAdded(existing, change);
  return {
    name,
    ...(selector ? { selector } : {}),
    ...(files?.length ? { declaredIn: files } : {}),
    ...(widths?.length ? { media: widths } : {}),
    ...(computed !== undefined && !sameText(computed, from) ? { computed } : {}),
    ...(added ? { added } : {}),
  };
}

/**
 * The list with this token's edit made, moved on or dropped. The first `from` is kept however often the value changes,
 * so what the page had stays what Claude is told it was (unless `restart`: the page has taken the last edit since); a
 * change back to it, as declared or as computed, in the same notation or another (`rgb(255, 0, 0)` for `#ff0000`),
 * drops the edit. A name that isn't a token changes nothing.
 */
export function recordToken(edits: TrackedEdit[], change: TokenChange, ctx: EditContext): TrackedEdit[] {
  const { name, to, selector } = change;
  if (!isTokenName(name) || (selector !== undefined && !isThemeSelector(selector))) return edits;
  const elementId = tokenElementId(name, selector);
  const existing = tokenEdit(edits, name, selector);
  const { from, computed } = startOf(existing, change);
  if (sameTokenValueExactly(from, to) || (computed !== undefined && sameTokenValueExactly(computed, to))) {
    return edits.filter((t) => t !== existing);
  }
  const next: TrackedEdit = {
    frameId: '',
    elementId,
    group: '',
    edit: {
      id: existing?.edit.id ?? ctx.idFor(elementId),
      framework: ctx.framework,
      css: ctx.css,
      token: targetOf(change, existing, from, computed),
      changes: [{ prop: name, from, to }],
      status: 'pending',
    },
    values: { [changeKey(name, null)]: { from, to } },
  };
  return existing ? edits.map((t) => (t === existing ? next : t)) : [...edits, next];
}

/** The edit without the changes that are given this token, or itself with none; null with nothing left. */
function withoutUses(t: TrackedEdit, name: string): TrackedEdit | null {
  const changes = t.edit.changes.filter((c) => c.token !== name);
  if (changes.length === t.edit.changes.length) return t;
  if (!changes.length) return null;
  const keys = new Set(changes.map((c) => changeKey(c.prop, c.media)));
  const values = Object.fromEntries(Object.entries(t.values).filter(([key]) => keys.has(key)));
  return { ...t, edit: { ...t.edit, changes }, values } as TrackedEdit;
}

export const pointsOnlyAt = (t: TrackedEdit, name: string): boolean =>
  isTokenTracked(t) && tokenValueOf(t) === `var(${name})`;

/**
 * The token and every new one that goes with it: those added pointing at it, or at one of those, which would name a
 * token nothing declares. A token the project has that was only pointed at it stays, so what uses that one is kept.
 */
export function goingWith(edits: readonly TrackedEdit[], name: string): Set<string> {
  const names = new Set([name]);
  // A set takes in what is added to it while it is gone through, and each name once, so a loop ends.
  for (const gone of names) {
    for (const t of edits) {
      if (t.edit.token?.added && pointsOnlyAt(t, gone)) names.add(t.edit.token.name);
    }
  }
  return names;
}

/** What removing an added token takes besides: the changes given it or one that goes with it, and the token edits. */
export function removedWith(edits: readonly TrackedEdit[], name: string): { uses: number; pointedBy: number } {
  const names = goingWith(edits, name);
  const uses = edits.flatMap((t) => t.edit.changes).filter((c) => c.token !== undefined && names.has(c.token));
  const pointing = edits.filter(
    (t) => t.elementId !== tokenElementId(name) && [...names].some((gone) => pointsOnlyAt(t, gone)),
  );
  return { uses: uses.length, pointedBy: pointing.length };
}

/**
 * The list without this added token, and without what was given it: each token edit that points at it, each new token
 * that goes with it (`goingWith`) and each change that uses any of them (an edit left with none goes), which would
 * otherwise name a token nothing declares. The list itself when it holds none of those.
 */
export function withoutToken(edits: TrackedEdit[], name: string): TrackedEdit[] {
  const names = [...goingWith(edits, name)];
  const kept = edits.flatMap((t) => {
    if (t.elementId === tokenElementId(name) || names.some((gone) => pointsOnlyAt(t, gone))) return [];
    return names.reduce<TrackedEdit | null>((left, gone) => left && withoutUses(left, gone), t) ?? [];
  });
  return kept.length === edits.length && kept.every((t, i) => t === edits[i]) ? edits : kept;
}
