// Undo back past an edit that is in the source (SPEC.md, "Verification"). Undo takes the board back; the source stays as
// Claude left it. So the list undo leaves says what it would take for the source to match: each change goes from what the
// source holds, not from what the page had before any, and a change undo took off altogether comes back as one that puts
// the old value back, not yet sent, so board and code never disagree without saying so. Undo's history never held what
// was sent; the edit undo leaves is one record (in the source as it stands), and what the same edit left there as it
// verified before, in changes it has since let go of, is the other (sourceLedger.ts). Plain functions;
// `useBoardHistory` asks as undo restores a list.

import type { Change, TokenEdit } from '../shared/edit.ts';
import { tokenAgrees } from '../shared/tokens.ts';
import { changeKey, isTokenTracked, type TrackedEdit, type ValuePair } from './edits.ts';
import { type Source, type SourceLedger, type Sources, withSources } from './sourceLedger.ts';
import { sameCssValue, sameTokenValueExactly } from './tokenValues.ts';

const keyOf = (c: Change) => changeKey(c.prop, c.media);

/** What one property is to be changed to, taken from the undone step, or from before any edit when it has none. */
interface Target {
  change: Change;
  values: ValuePair;
}

/** The change that takes a property the source holds back to what it held before any edit. */
function putBack({ change, origin, ...left }: Source): Target {
  const agrees = !!origin.token && tokenAgrees(origin.payload, origin.token);
  return {
    change: {
      ...change,
      from: left.payload,
      to: origin.payload,
      ...(left.token && { fromToken: left.token }),
      ...(agrees && { token: origin.token }),
    },
    values: { from: left.css, to: origin.css, ...(left.token && { fromToken: left.token }) },
  };
}

/** Whether two values are the same, as the kind of edit compares them. */
const sameAs = (token: boolean) => (token ? sameTokenValueExactly : sameCssValue);

/** The change as it reads from what the source holds; null when that is where it goes. */
function fromSource({ change, values }: Target, left: Source, token: boolean): Target | null {
  const same = sameAs(token);
  if (same(left.css, values.to)) return null;
  const { fromToken: _, ...rest } = change;
  return {
    change: {
      ...rest,
      from: token ? left.css : left.payload,
      ...(!token && left.token && { fromToken: left.token }),
    },
    values: { from: left.css, to: values.to, ...(!token && left.token && { fromToken: left.token }) },
  };
}

/** Each property's change from the source: the undone step's where it has one, else back to the start. */
function targets(t: TrackedEdit | undefined, sources: Sources, token: boolean): Target[] {
  const out: Target[] = [];
  const own = new Set<string>();
  for (const change of t?.edit.changes ?? []) {
    const key = keyOf(change);
    own.add(key);
    const values = t?.values[key];
    const left = sources.get(key);
    if (!values) continue;
    const next = left ? fromSource({ change, values }, left, token) : { change, values };
    if (next) out.push(next);
  }
  for (const [key, source] of sources) {
    // Nothing was there before a token the canvas added: there is no old value to put back.
    const before = source.origin.css;
    if (!own.has(key) && before !== '' && !sameAs(token)(source.css, before)) out.push(putBack(source));
  }
  return out;
}

/** The entry for an edit the undone step doesn't have: the one being left, with nothing of its conversation with Claude. */
function revived(was: TrackedEdit): TrackedEdit {
  const { notChosen: _, ...rest } = was;
  const edit = { ...was.edit };
  for (const gone of ['thread', 'rejected', 'note', 'reason', 'sentAt'] as const) delete edit[gone];
  return { ...rest, edit };
}

/**
 * What a token's computed start was says nothing of the new one, and a change from what the source holds adds no
 * token: it is there.
 */
function fromHeld(t: TrackedEdit): TrackedEdit['edit'] {
  if (!isTokenTracked(t)) return t.edit;
  const { computed: _, added: __, ...token } = (t.edit as TokenEdit).token;
  return { ...t.edit, token } as TrackedEdit['edit'];
}

const unchanged = (a: TrackedEdit, changes: Change[]) =>
  a.edit.changes.length === changes.length && changes.every((c, i) => c === a.edit.changes[i]);

/** The entry that says what it takes for the source to match the undone step; null when it already does. */
function rebased(t: TrackedEdit | undefined, was: TrackedEdit, sources: Sources): TrackedEdit | null {
  const next = targets(t, sources, isTokenTracked(was));
  if (!next.length) return null;
  const changes = next.map((n) => n.change);
  if (t && unchanged(t, changes)) return t;
  const base = t ?? revived(was);
  const values = Object.fromEntries(next.map((n) => [keyOf(n.change), n.values]));
  // A change the undone step never had is one that puts back what undo took off.
  const had = new Set((t?.edit.changes ?? []).map(keyOf));
  const back = changes.some((c) => !had.has(keyOf(c)));
  const edit = { ...fromHeld(base), changes } as TrackedEdit['edit'];
  return { ...base, edit, values, ...(back && { putBack: true as const }) };
}

/**
 * What the source holds for an edit the state being left has: what the ledger saw it leave, and what it holds as it
 * stands if it is in the source now (applied or verified). The ledger is told of the second, for the undo after this.
 */
function sourcesFor(was: TrackedEdit, inSource: (t: TrackedEdit) => boolean, ledger: SourceLedger): Sources {
  const before = ledger.get(was.edit.id);
  if (!inSource(was)) return before ?? new Map();
  const now = withSources(was, before);
  ledger.set(was.edit.id, now);
  return now;
}

/**
 * A token the canvas added, in the source now: undo can't take it out, so its edit stays listed where the step it goes
 * back to has none, or asks for the same.
 */
const addedToSource = (was: TrackedEdit, sources: Sources, inSource: boolean): boolean =>
  inSource && isTokenTracked(was) && [...sources.values()].some((s) => s.origin.css === '');

/**
 * The list undo (or redo) restores, given what the source holds for the edits in the state being left: each of their
 * changes starts from there and is dropped if that is where it goes, and what undo took off comes back as a change to
 * send. An edit `standing` says is exactly what Claude applied is as it was (redo), and so is one the source was never
 * seen to hold. The list itself when nothing needed it, so a caller can tell.
 */
export function rebaseUndone(
  to: TrackedEdit[],
  from: TrackedEdit[],
  inSource: (t: TrackedEdit) => boolean,
  ledger: SourceLedger = new Map(),
  standing: (t: TrackedEdit) => boolean = () => false,
): TrackedEdit[] {
  const out = to.flatMap((t) => {
    const was = from.find((f) => f.edit.id === t.edit.id);
    if (!was || was === t || standing(t) || was.edit.changes === t.edit.changes) return [t];
    const sources = sourcesFor(was, inSource, ledger);
    if (!sources.size) return [t];
    return rebased(t, was, sources) ?? (addedToSource(was, sources, inSource(was)) ? was : []);
  });
  const kept = new Set(to.map((t) => t.edit.id));
  for (const was of from.filter((f) => !kept.has(f.edit.id))) {
    const sources = sourcesFor(was, inSource, ledger);
    const back = rebased(undefined, was, sources) ?? (addedToSource(was, sources, inSource(was)) ? was : null);
    if (back) out.push(back);
  }
  const same = out.length === to.length && out.every((t, i) => t === to[i]);
  return same ? to : out;
}
