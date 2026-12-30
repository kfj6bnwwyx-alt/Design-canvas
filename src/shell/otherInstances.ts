// The other instances of a component, in the check of a change to it: what was found of them, and what is said of it.
// The element the change was made on decides verified or failed (verdict.ts). Where the change goes everywhere, others
// that differ are only said: each may be a variant. Where it goes to one use, one that changed too fails it only where it
// certainly comes from another use; else it may be the same one drawn again, and is said. Where they weren't compared,
// that is said too. Pure; otherChecks.ts does the reading.

import { reachPlace } from '../shared/componentReach.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { deviceOf, type FrameModel } from './board.ts';
import { changeKey, type TrackedEdit } from './edits.ts';
import type { OthersMeasured } from './otherReads.ts';
import { differences } from './verify.ts';
import { deviceByName } from './viewport.ts';

export type Instance = OthersMeasured['instances'][number];
type Wanted = Partial<Record<StyleProp, string>>;

/** What a look at them came to, all screens together. */
export interface Tally {
  /** Why some weren't compared, each once. */
  why: string[];
  compared: number;
}

/** What the others add to the check of an edit that landed: a note, or why it failed after all. */
export interface OthersSay {
  note?: string;
  failed?: string;
}

/** What the edit asks of an element in this screen: its all-widths changes, under those for the screen's size. */
export function expectedOn(t: TrackedEdit, frame: FrameModel): Wanted {
  const { media } = deviceByName(deviceOf(frame).name);
  const want: Wanted = {};
  for (const c of t.edit.changes) {
    const value = t.values[changeKey(c.prop, c.media)]?.to;
    if (value === undefined || (c.media && c.media !== media)) continue;
    if (c.media || want[c.prop as StyleProp] === undefined) want[c.prop as StyleProp] = value;
  }
  return want;
}

/** Whether two edits change one property, whatever the width. */
export const shareProp = (a: TrackedEdit, b: TrackedEdit): boolean =>
  a.edit.changes.some((c) => b.edit.changes.some((d) => d.prop === c.prop));

/** The other edits that change the same property of elements written at the same place, in the same version. */
export function besideIt(t: TrackedEdit, edits: readonly TrackedEdit[], reach: 'every' | 'one'): TrackedEdit[] {
  const place = reachPlace(t.edit);
  if (place === null) return [];
  return edits.filter(
    (e) =>
      e.edit.id !== t.edit.id &&
      e.group === t.group &&
      reachPlace(e.edit) === place &&
      e.edit.componentReach?.reach === reach &&
      shareProp(e, t),
  );
}

/**
 * How the others are to be judged for an edit, or why they aren't: null for one that is no component's. `inSource` says
 * of a change to every one that it is done, so the others are read as it left them.
 */
export function judged(
  t: TrackedEdit,
  edits: readonly TrackedEdit[],
  inSource: (t: TrackedEdit) => boolean = () => false,
): 'every' | 'one' | { why: string } | null {
  const reach = t.edit.componentReach;
  if (!reach) return null;
  if (reachPlace(t.edit) === null) return { why: 'the page doesn’t say where they are written' };
  if (reach.reach === 'every') return 'every';
  if (reach.inList) return { why: 'the rows of a list change together' };
  const also = besideIt(t, edits, 'every').some((e) => !inSource(e));
  return also ? { why: `another edit changes the same for every ${reach.name}` } : 'one';
}

export const differs = (want: Wanted, { styles, wanted }: Instance): boolean =>
  differences(want, styles, wanted).length > 0;

const NONE_FOUND = 'No others were found on the board to compare';
function others(n: number): string {
  return `${n} other${n === 1 ? '' : 's'}`;
}

/** What is said of those not compared, or undefined where all were. */
export function notCompared({ why, compared }: Tally): string | undefined {
  if (!why.length) return undefined;
  const which = compared ? 'Not all the others were compared' : 'The others weren’t compared';
  return `${which}: ${why.join(', ')}`;
}

/** Of a deployed site, whose others are never read: which deploy they show can't be told. */
export const DEPLOYED_OTHERS = notCompared({ why: ['this is a deployed site'], compared: 0 });

/** Sentences of a note, one after another. */
const joined = (...said: (string | undefined)[]): OthersSay => {
  const note = said.filter((s) => s !== undefined).reduce((a, b) => `${a}${/[.!?]$/.test(a) ? '' : '.'} ${b}`, '');
  return note ? { note: note.replace(/^\. /, '') } : {};
};

/** Of the others under a change to every one: how many don't have it, and of those how many are the changed one's kind. */
export interface Differing extends Tally {
  differ: number;
  alike: number;
}

export function differing(
  screens: readonly { want: Wanted; instances: readonly Instance[] }[],
  why: string[] = [],
): Differing {
  // One with a change of its own is as that change has it.
  const all = screens.flatMap(({ want, instances }) =>
    instances.filter((i) => !i.own).map((i) => ({ i, off: differs(want, i) })),
  );
  const off = all.filter((x) => x.off);
  return { why, compared: all.length, differ: off.length, alike: off.filter((x) => x.i.like).length };
}

/** What is said of those that don't have a change made for every one. */
function notChanged({ compared, differ, alike }: Differing): string | undefined {
  if (!differ) return undefined;
  if (differ === compared && alike) {
    const none = compared === 1 ? 'The 1 other didn’t change' : `None of the ${others(compared)} changed`;
    return `${none}. It may have been written where this one is used.`;
  }
  const look = `${differ} of ${compared} others ${differ === 1 ? 'looks' : 'look'} different`;
  // One of the same kind that differs is no variant: something of its own holds it, or it was missed.
  return alike ? look : `${look}, perhaps a variant`;
}

export function saidOfEvery(d: Differing): OthersSay {
  if (!d.compared && !d.why.length) return { note: NONE_FOUND };
  return joined(notChanged(d), notCompared(d));
}

/** What became of the others in one screen, under a change to only one. */
export interface Moves {
  compared: number;
  /** Where each that took the change is used, as far as the page says. */
  changed: (string | undefined)[];
  /** How many had what was asked for before it was. */
  had: number;
}

/**
 * Which instances took the change that weren't asked to: not as they were before, and now as wanted. Null where there
 * are more or fewer than there were, since which is which can't be told.
 */
export function movesOf(want: Wanted, before: readonly Instance[], after: readonly Instance[]): Moves | null {
  if (before.length !== after.length) return null;
  const moves: Moves = { compared: 0, changed: [], had: 0 };
  after.forEach((now, i) => {
    // One with a change of its own has been changed by that.
    if (now.own || before[i].own) return;
    moves.compared++;
    if (!differs(want, before[i])) moves.had++;
    const moved = Object.keys(want).some((p) => now.styles[p as StyleProp] !== before[i].styles[p as StyleProp]);
    if (moved && !differs(want, now)) moves.changed.push(now.usedIn);
  });
  return moves;
}

/** What is known of where a change to only one was written. */
export interface Written {
  /** Where the changed one is used, as far as the page says. */
  usedIn?: string;
  /** The component's file, where that is certainly the only one written, and holds no use of it. */
  only?: string;
}

/**
 * What is said of the others after a change to only one. The nearest marked element around an instance doesn't tell
 * one use from another by itself (a component with no element of its own may stand between), so it fails only where
 * nothing but the component was written and one that is used somewhere else changed.
 */
export function saidOfOne(name: string, moves: Moves, why: string[], { usedIn, only }: Written): OthersSay {
  const { compared, changed, had } = moves;
  if (only && usedIn && changed.some((at) => at && at !== usedIn)) {
    const n = changed.length;
    return {
      failed: `It changed more than this one: ${n} other ${n === 1 ? 'instance' : 'instances'} changed too.`,
    };
  }
  if (!compared && !why.length) return { note: NONE_FOUND };
  if (compared && had === compared) {
    return joined(notCompared({ why: ['they had this value already', ...why], compared: 0 }));
  }
  const too = changed.length ? `${others(changed.length)} changed too` : undefined;
  const from = only ? `: the change was written in ${only}, which every ${name} comes from` : ', perhaps the same use';
  return joined(too && too + from, notCompared({ why, compared }));
}
