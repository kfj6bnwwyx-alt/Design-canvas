// A three-way merge of the edits list: what this tab holds (`mine`), what the project holds now (`theirs`), and the
// list both started from (`base`, the one this tab last loaded or saved). By edit id, and by property and breakpoint
// within one edit, so two browsers that changed different things lose neither (SPEC.md "Saved edits"). Nobody is asked:
// of two values for the same property the later save's stands, as it did when lists were saved whole.

import type { Change, Edit } from '../shared/edit.ts';
import { isObject } from '../shared/guards.ts';
import { samePage } from '../shared/paths.ts';
import { type EditPages, NO_ROUTES } from './editPages.ts';
import { changeKey, isTokenTracked, onPage, onSiblingOf, type TrackedEdit, type ValuePair } from './edits.ts';
import { withoutToken } from './tokenEdits.ts';

export interface EditsMergeOptions {
  /** Whose value stands where both changed the same property: this tab's (its save is the later one) unless said. */
  prefer?: 'mine' | 'theirs';
  /** Whether Claude has been sent an edit: one that was keeps its id when two of one element are put together. */
  isSent?: (id: string) => boolean;
  /** Whether a sent edit is in the source, checked. */
  isVerified?: (t: TrackedEdit) => boolean;
  /** Which addresses are one page for edits: two edits of one element, made on two of a route's, are one. */
  pages?: EditPages;
}

/** One property's change and its raw values, which only make sense together. */
interface Entry {
  change: Change;
  value: ValuePair | undefined;
}

type Entries = Map<string, Entry>;

/** JSON with every object's keys in order: an edit read back from the project may hold the same things in another. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    isObject(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );

/** Whether two edits, or two lists of them, say the same. */
export const sameEdits = (a: unknown, b: unknown): boolean => a === b || canonical(a) === canonical(b);

/** One value of three: the side that changed it has it; where both did, a value stands over a removal, then `prefer`. */
function pick<T>(base: T | undefined, mine: T | undefined, theirs: T | undefined, prefer: 'mine' | 'theirs') {
  if (sameEdits(mine, theirs) || sameEdits(mine, base)) return theirs;
  if (sameEdits(theirs, base)) return mine;
  if (mine === undefined || theirs === undefined) return mine ?? theirs;
  return prefer === 'mine' ? mine : theirs;
}

const entriesOf = (t: TrackedEdit | undefined): Entries =>
  new Map(
    t?.edit.changes.map((change) => {
      const key = changeKey(change.prop, change.media);
      return [key, { change, value: t.values[key] }];
    }),
  );

/** The fields of two objects, each as the side that changed it has it. */
function mergedFields<T extends object>(base: T | undefined, mine: T, theirs: T, prefer: 'mine' | 'theirs'): T {
  const of = (t: T | undefined) => (t ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
    const value = pick(of(base)[key], of(mine)[key], of(theirs)[key], prefer);
    if (value !== undefined) out[key] = value;
  }
  return out as T;
}

/**
 * The side that put the edit on another element since `base`, or null where neither or both did. An element is told
 * by what finds it: its line in the source moves under an edit that stays where it is.
 */
function reanchoredBy(base: Edit | undefined, mine: Edit, theirs: Edit): Edit | null {
  if (!base) return null;
  const on = ({ element }: Edit) => element && [element.selector, element.text, element.html];
  const moved = [mine, theirs].filter((e) => !sameEdits(on(e), on(base)));
  return moved.length === 1 ? moved[0] : null;
}

/**
 * How far an edit to a component goes, from both sides: one tab's choice and what the other learnt of its use both
 * stand. What is said of two different components is never put together, and of an edit put on another element only
 * that one's component is said.
 */
function mergedReach(base: Edit | undefined, mine: Edit, theirs: Edit, prefer: 'mine' | 'theirs') {
  const [b, m, t] = [base?.componentReach, mine.componentReach, theirs.componentReach];
  const moved = reanchoredBy(base, mine, theirs);
  if (moved) {
    const facts = moved.componentReach;
    return facts && { ...facts, reach: pick(b?.reach, m?.reach, t?.reach, prefer) ?? facts.reach };
  }
  if (!m || !t || m.name !== t.name || m.file !== t.file) return pick(b, m, t, prefer);
  return mergedFields(b, m, t, prefer);
}

/** One edit's own fields from both sides. */
function mergedOwn(base: Edit | undefined, mine: Edit, theirs: Edit, prefer: 'mine' | 'theirs'): Edit {
  const own = mergedFields(base, mine, theirs, prefer);
  const componentReach = mergedReach(base, mine, theirs, prefer);
  const { componentReach: _, ...rest } = own;
  const element = reanchoredBy(base, mine, theirs)?.element ?? own.element;
  return { ...rest, ...(element && { element }), ...(element && componentReach && { componentReach }) } as Edit;
}

/** The edit `to` with these changes and no others; null with none. */
function withEntries(to: TrackedEdit, entries: Entries): TrackedEdit | null {
  if (entries.size === 0) return null;
  const values: TrackedEdit['values'] = {};
  for (const [key, { value }] of entries) if (value) values[key] = value;
  return { ...to, edit: { ...to.edit, changes: [...entries.values()].map((e) => e.change) }, values };
}

/** The changes of one edit from both sides. A side without the edit discarded all of them. */
function mergedEntries(
  base: TrackedEdit | undefined,
  mine: TrackedEdit | undefined,
  theirs: TrackedEdit | undefined,
  prefer: 'mine' | 'theirs',
): Entries {
  const [b, m, t] = [entriesOf(base), entriesOf(mine), entriesOf(theirs)];
  const out: Entries = new Map();
  for (const key of new Set([...t.keys(), ...m.keys()])) {
    const entry = pick(b.get(key), m.get(key), t.get(key), prefer);
    if (entry) out.set(key, entry);
  }
  return out;
}

/**
 * One edit from both sides, or null when it's discarded. An edit only one side touched is that side's very own, so
 * where it stands with Claude, which is told by its changes, doesn't move. What one side discarded and the other went
 * on changing keeps only what was changed since.
 */
function mergedEdit(
  base: TrackedEdit | undefined,
  mine: TrackedEdit | undefined,
  theirs: TrackedEdit | undefined,
  prefer: 'mine' | 'theirs',
): TrackedEdit | null {
  if (sameEdits(mine, theirs) || sameEdits(mine, base)) return theirs ?? null;
  if (sameEdits(theirs, base)) return mine ?? null;
  const either = mine ?? theirs;
  // A token's edit is one change whose parts must agree, so it is never put together from two.
  if (!either || isTokenTracked(either)) return pick(base, mine, theirs, prefer) ?? null;
  const entries = mergedEntries(base, mine, theirs, prefer);
  if (!mine || !theirs) return withEntries(either, entries);
  const whole = {
    ...mergedFields(base, mine, theirs, prefer),
    edit: mergedOwn(base?.edit, mine.edit, theirs.edit, prefer),
  };
  return withEntries(whole, entries);
}

/** Whether two edits are about the same thing: the same token's declaration, or the same element in the same group. */
function sameThing(a: TrackedEdit, b: TrackedEdit): boolean {
  if (isTokenTracked(a) || isTokenTracked(b)) return a.elementId === b.elementId;
  return sameSpot(a, b) && a.edit.element !== undefined && onPage(b, a.edit.element.page);
}

const sameSpot = (a: TrackedEdit, b: TrackedEdit): boolean =>
  a.group === b.group && a.edit.element !== undefined && b.edit.element?.selector === a.edit.element.selector;

/** The same element on two addresses of a param route, told as `findEdit` does: by its selector and its kind. */
const sameOnRoute = (a: TrackedEdit, b: TrackedEdit, pages: EditPages): boolean =>
  sameSpot(a, b) && a.edit.element !== undefined && onSiblingOf(b, a.edit.element, pages);

/**
 * `t` under this id, in the place of `held`: the same element's edit, as the list has it. One made on another address of
 * its route takes the address and the record of the one it joins, which its screen and element are of.
 */
const inPlaceOf = (held: TrackedEdit, t: TrackedEdit, id: string): TrackedEdit => {
  const [there, here] = [held.edit.element, t.edit.element];
  const moved = there && here && !samePage(there.page, here.page);
  return {
    ...t,
    frameId: held.frameId,
    elementId: held.elementId,
    edit: { ...t.edit, id, ...(moved && { element: there }) } as Edit,
  };
};

/**
 * The one edit that `had`, the project's, and `added`, this tab's, make. With neither sent to Claude, the project's
 * keeps its id and the preferred side's values stand. With one sent, that one keeps its id, so it reads as changed
 * since sent, and the unsent values stand over what was sent, which Claude still has: nothing typed and not yet sent is
 * lost without a word. Once the sent one is verified the source holds it, so what's left is the unsent changes alone, as
 * a later change in one tab starts over (editRestart.ts).
 */
function oneOf(had: TrackedEdit, added: TrackedEdit, options: Required<EditsMergeOptions>): TrackedEdit | null {
  const { isSent, isVerified, prefer } = options;
  const sent = [had, added].find((t) => isSent(t.edit.id));
  if (!sent) return mergedEdit(undefined, inPlaceOf(had, added, had.edit.id), had, prefer);
  const over = inPlaceOf(had, sent === had ? added : had, sent.edit.id);
  return isVerified(sent) ? over : mergedEdit(undefined, over, inPlaceOf(had, sent, sent.edit.id), 'mine');
}

/**
 * An edit new in this tab, put with one on the same element that's in the project: a tab makes one edit per element, so
 * two tabs that each began one mean the same. With both sent, Claude knows both, and both stay.
 */
function foldInto(list: TrackedEdit[], added: TrackedEdit, options: Required<EditsMergeOptions>): TrackedEdit[] {
  const sent = options.isSent(added.edit.id);
  const free = (t: TrackedEdit) => !(sent && options.isSent(t.edit.id));
  // One on the very same page first: a route may have an edit on each of two addresses from before it was known.
  const here = list.findIndex((t) => sameThing(t, added) && free(t));
  const at = here >= 0 ? here : list.findIndex((t) => sameOnRoute(t, added, options.pages) && free(t));
  if (at < 0) return [...list, added];
  const one = oneOf(list[at], added, options);
  return one ? list.map((t, i) => (i === at ? one : t)) : list;
}

export function mergeEdits(
  base: readonly TrackedEdit[],
  mine: readonly TrackedEdit[],
  theirs: readonly TrackedEdit[],
  { prefer = 'mine', isSent = () => false, isVerified = () => false, pages = NO_ROUTES }: EditsMergeOptions = {},
): TrackedEdit[] {
  const byId = (list: readonly TrackedEdit[]) => new Map(list.map((t) => [t.edit.id, t]));
  const [was, here, there] = [byId(base), byId(mine), byId(theirs)];
  let out: TrackedEdit[] = [];
  for (const [id, t] of there) {
    const merged = mergedEdit(was.get(id), here.get(id), t, prefer);
    if (merged) out.push(merged);
  }
  for (const [id, m] of here) {
    if (there.has(id)) continue;
    const merged = mergedEdit(was.get(id), m, undefined, prefer);
    // One discarded there but changed here since is folded too: a fold is what may have discarded it.
    if (merged) out = foldInto(out, merged, { prefer, isSent, isVerified, pages });
  }
  return withoutRemoved(out, [...base, ...mine, ...theirs], isVerified);
}

/** A new token one side removed takes what the other gave it meanwhile, as removing it in one tab does. */
function withoutRemoved(out: TrackedEdit[], seen: readonly TrackedEdit[], isVerified: (t: TrackedEdit) => boolean) {
  const kept = new Set(out.map((t) => t.elementId));
  return seen.reduce((list, t) => {
    const token = t.edit.token;
    return token?.added && !kept.has(t.elementId) && !isVerified(t) ? withoutToken(list, token.name) : list;
  }, out);
}
