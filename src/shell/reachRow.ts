// What an edit's row says of how far its change goes: to every one or this one, what another change does to the same, and
// what is only kept as it was. Pure.

import { changeKey, type TrackedEdit } from '../model/edits.ts';
import { MOST_PREVIEWED } from '../shared/componentReach.ts';
import { besideIt } from './otherInstances.ts';
import { reachLine } from './reachWords.ts';

const listed = (props: string[]): string => props.join(' and ');

/** The properties two edits give different values, in the same width. */
const clashing = (a: TrackedEdit, b: TrackedEdit): string[] =>
  a.edit.changes
    .filter((c) => {
      const key = changeKey(c.prop, c.media);
      const [mine, theirs] = [a.values[key]?.to, b.values[key]?.to];
      return mine !== undefined && theirs !== undefined && mine !== theirs;
    })
    .map((c) => c.prop);

/** Said of a change for every one that shares a property with another such change, both still to be written. */
function clash(t: TrackedEdit, edits: readonly TrackedEdit[], inSource: (t: TrackedEdit) => boolean): string | null {
  const reach = t.edit.componentReach;
  if (reach?.reach !== 'every' || t.notChosen || inSource(t)) return null;
  const others = besideIt(t, edits, 'every').filter((e) => !e.notChosen && !inSource(e));
  const props = [...new Set(others.flatMap((e) => clashing(t, e)))];
  if (!props.length) return null;
  return `Another change for every ${reach.name} sets ${listed(props)} too. The board shows one of them`;
}

/** A change from what it has to the same: it stays so while another change goes to every one. */
function kept(t: TrackedEdit): string | null {
  const props = t.edit.changes.filter((c) => {
    const value = t.values[changeKey(c.prop, c.media)];
    return value && value.from === value.to;
  });
  return props.length ? `Keeps its own ${listed(props.map((c) => c.prop))}` : null;
}

/** Of an edit put on another element, until a component is known of that one. */
const DROPPED = 'It no longer says how far it goes: which component this element is in can’t be told';

export function reachNotes(
  t: TrackedEdit,
  edits: readonly TrackedEdit[],
  inSource: (t: TrackedEdit) => boolean,
  /** A page had more instances than are previewed. */
  capped = false,
): string[] {
  const reach = t.edit.componentReach;
  if (!reach) return t.reachDropped && !inSource(t) ? [DROPPED] : [];
  const first = capped && !inSource(t) ? `Previewed on the first ${MOST_PREVIEWED} of a page only` : null;
  return [reachLine(reach), clash(t, edits, inSource), kept(t), first].filter((s) => s !== null);
}
