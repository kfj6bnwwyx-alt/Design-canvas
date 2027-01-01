// The other instances of a component, in the check of a change to it: what was found of them, and what is said of it.
// The element the change was made on decides verified or failed (verdict.ts). Where the change goes everywhere, others
// that differ are only said, since each may be a variant, unless every one of them certainly should have changed and
// is as it was: the change wasn't made for every one then, and it fails. Where it goes to one use, one that changed too fails it only where it
// certainly comes from another use; else it may be the same one drawn again, and is said. Where they weren't compared,
// that is said too. Pure; otherChecks.ts does the reading.

import { deviceOf, type FrameModel } from '../model/board.ts';
import { changeKey, type TrackedEdit } from '../model/edits.ts';
import { deviceByName } from '../model/viewport.ts';
import { reachPlace } from '../shared/componentReach.ts';
import type { StyleProp } from '../shared/protocol.ts';
import type { OthersMeasured } from './otherReads.ts';
import { differences } from './verify.ts';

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

/** One side of the edit's changes in this screen: its all-widths ones, under those for the screen's size. */
function valuesOn(t: TrackedEdit, frame: FrameModel, side: 'from' | 'to'): Wanted {
  const { media } = deviceByName(deviceOf(frame).name);
  const values: Wanted = {};
  for (const c of t.edit.changes) {
    const value = t.values[changeKey(c.prop, c.media)]?.[side];
    if (value === undefined || (c.media && c.media !== media)) continue;
    if (c.media || values[c.prop as StyleProp] === undefined) values[c.prop as StyleProp] = value;
  }
  return values;
}

/** What the edit asks of an element in this screen. */
export const expectedOn = (t: TrackedEdit, frame: FrameModel): Wanted => valuesOn(t, frame, 'to');

/** What the element it was made on had before it, in this screen. */
export const heldOn = (t: TrackedEdit, frame: FrameModel): Wanted => valuesOn(t, frame, 'from');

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

const propsOf = (want: Wanted) => Object.keys(want) as StyleProp[];

/** The properties an instance doesn't have as the edit asks, each judged by itself. */
const lacks = (want: Wanted, { styles, wanted }: Instance): StyleProp[] =>
  propsOf(want).filter((p) => differences({ [p]: want[p] }, styles, wanted).length > 0);

const NONE_FOUND = 'No others were found on the board to compare';
function others(n: number): string {
  return `${n} other${n === 1 ? '' : 's'}`;
}

const OWN = 'each has a change of its own';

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
  /** The properties they differ in, where some of what was asked for was taken; else null: they have none of it. */
  partly: StyleProp[] | null;
  /** How many were left out, having a change of their own. */
  own: number;
  /** Every one was compared and certainly should have changed, and is as it was. */
  missed: boolean;
}

/** What one screen has of the others. */
export interface ScreenOthers {
  want: Wanted;
  instances: readonly Instance[];
  /** What the changed element had before; left out where that doesn't say what these had. */
  was?: Wanted;
  /** The changed element is in this screen, so its page is known to have the new code. */
  shown?: boolean;
}

/**
 * Whether one is certainly as it was and was to change: of the same tag and classes, so nothing of its own sets what was
 * asked, and in each property still at the value the changed one had.
 */
function stayed({ want, was }: ScreenOthers, i: Instance): boolean {
  if (!i.like || !was) return false;
  const before = propsOf(want).map((p) => [p, was[p]] as const);
  if (before.some(([, value]) => value === undefined)) return false;
  return lacks(want, i).length === before.length && differences(Object.fromEntries(before), i.styles).length === 0;
}

const compared = (s: ScreenOthers): Instance[] => s.instances.filter((i) => !i.own);

/** Whether none of them took a change each certainly should have; one screen at least is known to be up to date. */
const missedAll = (screens: readonly ScreenOthers[]): boolean =>
  screens.some((s) => s.shown && compared(s).length > 0) &&
  screens.every((s) => compared(s).every((i) => stayed(s, i)));

export function differing(screens: readonly ScreenOthers[], why: string[] = []): Differing {
  // One with a change of its own is as that change has it.
  const all = screens.flatMap((s) =>
    compared(s).map((i) => ({ i, off: lacks(s.want, i), asked: propsOf(s.want).length })),
  );
  const off = all.filter((x) => x.off.length > 0);
  const took = off.some((x) => x.off.length < x.asked);
  const inAny = (p: StyleProp) => off.some((x) => x.off.includes(p));
  return {
    why,
    compared: all.length,
    differ: off.length,
    alike: off.filter((x) => x.i.like).length,
    partly: took ? [...new Set(screens.flatMap((s) => propsOf(s.want)))].filter(inAny) : null,
    own: screens.flatMap((s) => s.instances).filter((i) => i.own).length,
    missed: !why.length && missedAll(screens),
  };
}

/** What is said of those that don't have a change made for every one. */
function notChanged({ compared, differ, alike, partly }: Differing): string | undefined {
  if (!differ) return undefined;
  if (differ === compared && alike && !partly) {
    const none = compared === 1 ? 'The 1 other didn’t change' : `None of the ${others(compared)} changed`;
    return `${none}. It may have been written where this one is used.`;
  }
  const look = `${differ} of ${compared} others ${differ === 1 ? 'looks' : 'look'} different${partly ? ` in ${partly.join(' and ')}` : ''}`;
  // One of the same kind that differs is no variant: something of its own holds it, or it was missed.
  return alike ? look : `${look}, perhaps a variant`;
}

/** Why some weren't compared, with the reason none was where each was left out for a change of its own. */
const whyNone = ({ why, compared, own }: Tally & { own: number }): string[] => (!compared && own ? [...why, OWN] : why);

export function saidOfEvery(d: Differing): OthersSay {
  const why = whyNone(d);
  if (!d.compared && !why.length) return { note: NONE_FOUND };
  if (d.missed) return { failed: notChanged(d) };
  return joined(notChanged(d), notCompared({ why, compared: d.compared }));
}

/** What became of the others in one screen, under a change to only one. */
export interface Moves {
  compared: number;
  /** Those that took some of the change: where each is used, as far as the page says, and what it took. */
  changed: { usedIn?: string; took: StyleProp[]; all: boolean }[];
  /** What went to some other value than was asked for, of each that has such. */
  strayed: StyleProp[][];
  /** How many had what was asked for before it was. */
  had: number;
  /** How many were left out, having a change of their own. */
  own: number;
}

/**
 * What became of the instances that weren't asked to change, a property at a time: one that isn't as it was before took
 * the change if it is now as wanted (whatever else holds its other properties), and else went to another value. Null
 * where there are more or fewer than there were, since which is which can't be told.
 */
export function movesOf(want: Wanted, before: readonly Instance[], after: readonly Instance[]): Moves | null {
  if (before.length !== after.length) return null;
  const moves: Moves = { compared: 0, changed: [], strayed: [], had: 0, own: 0 };
  after.forEach((now, i) => {
    // One with a change of its own has been changed by that.
    if (now.own || before[i].own) {
      moves.own++;
      return;
    }
    moves.compared++;
    if (!lacks(want, before[i]).length) moves.had++;
    const moved = propsOf(want).filter((p) => now.styles[p] !== before[i].styles[p]);
    const off = lacks(want, now);
    const took = moved.filter((p) => !off.includes(p));
    const strayed = moved.filter((p) => off.includes(p));
    if (took.length) moves.changed.push({ usedIn: now.usedIn, took, all: took.length === propsOf(want).length });
    if (strayed.length) moves.strayed.push(strayed);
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

const named = (props: StyleProp[]): string => ` (${[...new Set(props)].join(', ')})`;

/** How many took the change, and what of it where none took all; and how many went to some other value. */
function whatBecame(changed: Moves['changed'], strayed: Moves['strayed']): string[] {
  const part = changed.some((c) => c.all) ? '' : named(changed.flatMap((c) => c.took));
  return [
    ...(changed.length ? [`${others(changed.length)} changed too${part}`] : []),
    ...(strayed.length ? [`${others(strayed.length)} went to another value${named(strayed.flat())}`] : []),
  ];
}

/**
 * What is said of the others after a change to only one. The nearest marked element around an instance doesn't tell
 * one use from another by itself (a component with no element of its own may stand between), so it fails only where
 * nothing but the component was written and one that is used somewhere else changed.
 */
export function saidOfOne(name: string, moves: Moves, whyNot: string[], { usedIn, only }: Written): OthersSay {
  const { compared, changed, strayed, had, own } = moves;
  if (only && usedIn && changed.some((c) => c.usedIn && c.usedIn !== usedIn)) {
    const n = changed.length;
    return {
      failed: `It changed more than this one: ${n} other ${n === 1 ? 'instance' : 'instances'} changed too.`,
    };
  }
  const why = whyNone({ why: whyNot, compared, own });
  if (!compared && !why.length) return { note: NONE_FOUND };
  const became = whatBecame(changed, strayed);
  if (compared && had === compared && !became.length) {
    return joined(notCompared({ why: ['they had this value already', ...why], compared: 0 }));
  }
  const from = only ? `: the change was written in ${only}, which every ${name} comes from` : ', perhaps the same use';
  const [first, ...more] = became;
  return joined(first && first + from, ...more, notCompared({ why, compared }));
}
