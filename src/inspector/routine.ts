// What happens on a page every few seconds anyway, and so is no news (pageChanges.ts). A held page's loops are let run
// for a while when it changes (lateFrames.ts), but a clock, a poll that re-renders, or a timer that re-arms itself
// changes it again and again: taken as news, it would keep the loops running, or, once that's cut short, block a real
// change from being heard. So each source of change (a timer's key, timerKeys.ts; each kind of change to an element,
// so two timers changing one element, its text and an attribute, are followed apart; the function a chain of frames
// starts with) is followed: one that has come a third time at a steady period, no more
// than `ROUTINE_MAX_MS` apart, is routine until it stops or its period changes.

/** Further apart than this, something that repeats is still news each time: a toast every ten seconds. */
export const ROUTINE_MAX_MS = 6000;
/** How far a period may stray and still be steady: a timer's jitter. */
const STRAY = 0.25;
const STRAY_MS = 40;

interface Seen {
  last: number;
  /** The time between the last two. */
  gap: number;
  /** How many gaps in a row have been steady. */
  steady: number;
}

const steadyAs = (gap: number, before: number) =>
  before > 0 && Math.abs(gap - before) <= Math.max(STRAY_MS, before * STRAY);

/** The most string keys followed at once: past this they're all forgotten, and come as news again. */
export const MAX_KEYS = 512;
/** The most kinds of change followed on one element. */
const MAX_PARTS = 16;

/** Something that comes again and again: an element, a function, or a timer's key (timerKeys.ts). */
export type Source = object | string;

export class Routine {
  private readonly byObject = new WeakMap<object, Map<string, Seen>>();
  private readonly byKey = new Map<string, Seen>();

  /** `key` fired at `now`, as `part` of it (what kind of change, on an element): whether that's routine. */
  seen(key: Source, now: number, part = ''): boolean {
    const seen = this.table(key);
    const was = typeof key === 'string' ? seen.get(key) : seen.get(part);
    if (!was) {
      if (seen.size >= (typeof key === 'string' ? MAX_KEYS : MAX_PARTS)) seen.clear();
      seen.set(typeof key === 'string' ? key : part, { last: now, gap: 0, steady: 0 });
      return false;
    }
    const gap = now - was.last;
    was.steady = gap <= ROUTINE_MAX_MS && steadyAs(gap, was.gap) ? was.steady + 1 : 0;
    was.gap = gap;
    was.last = now;
    return was.steady >= 1;
  }

  private table(key: Source): Map<string, Seen> {
    if (typeof key === 'string') return this.byKey;
    let parts = this.byObject.get(key);
    if (!parts) {
      parts = new Map();
      this.byObject.set(key, parts);
    }
    return parts;
  }
}
