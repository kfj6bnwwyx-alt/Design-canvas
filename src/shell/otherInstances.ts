// The other instances of a component, in the check of a change to it. The element the change was made on decides
// verified or failed (verdict.ts). Where the change goes everywhere, others that differ are only said: each may be a
// variant. Where it goes to one place, another that changed too says more was changed than asked for.

import { reachPlace } from '../shared/componentReach.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { deviceOf, type FrameModel } from './board.ts';
import { changeKey, type TrackedEdit } from './edits.ts';
import type { OthersMeasured } from './otherReads.ts';
import { differences } from './verify.ts';
import { deviceByName } from './viewport.ts';

export type Instance = OthersMeasured['instances'][number];
type Wanted = Partial<Record<StyleProp, string>>;

export interface Others {
  looked: number;
  differ: number;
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

/** Which others are to be looked at for an edit: none unless it is a change to a component whose place is known. */
export function judged(t: TrackedEdit, edits: readonly TrackedEdit[]): 'every' | 'one' | null {
  const reach = t.edit.componentReach;
  const place = reachPlace(t.edit);
  if (!reach || place === null) return null;
  if (reach.reach === 'every') return 'every';
  // A list's rows change together. With a change to every one of the same element waiting, what changed is no news.
  const also = edits.some((e) => e !== t && e.edit.componentReach?.reach === 'every' && reachPlace(e.edit) === place);
  return reach.inList || also ? null : 'one';
}

const differs = (want: Wanted, { styles, wanted }: Instance): boolean => differences(want, styles, wanted).length > 0;

export const differing = (all: readonly { want: Wanted; instances: readonly Instance[] }[]): Others => ({
  looked: all.reduce((n, s) => n + s.instances.length, 0),
  differ: all.reduce((n, s) => n + s.instances.filter((i) => differs(s.want, i)).length, 0),
});

export const othersNote = ({ looked, differ }: Others): string | undefined =>
  differ ? `${differ} of ${looked} look different, perhaps a variant` : undefined;

/**
 * How many instances took the change that weren't asked to: not as they were before, and now as wanted. A screen whose
 * count moved is left out, since which is which can't be told.
 */
export function changedToo(want: Wanted, before: readonly Instance[], after: readonly Instance[]): number {
  if (before.length !== after.length) return 0;
  return after.filter((now, i) => {
    const moved = Object.keys(want).some((p) => now.styles[p as StyleProp] !== before[i].styles[p as StyleProp]);
    return moved && !differs(want, now);
  }).length;
}

export const changedTooReason = (n: number): string =>
  `It changed more than this one: ${n} other ${n === 1 ? 'instance' : 'instances'} changed too.`;
