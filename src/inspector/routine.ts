// What happens on a page every few seconds anyway, and so is no news (pageChanges.ts). A held page's loops are let run
// for a while when it changes (lateFrames.ts), but a clock, a poll that re-renders, or a timer that re-arms itself
// changes it again and again: taken as news, it would keep the loops running, or, once that's cut short, block a real
// change from being heard. So each source of change (the function a timer runs, the element a change lands on, the
// function a chain of frames starts with) is followed: one that has come a third time at a steady period, no more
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

export class Routine {
  private readonly seenAt = new WeakMap<object, Seen>();

  /** `key` fired at `now`: whether that's routine. */
  seen(key: object, now: number): boolean {
    const was = this.seenAt.get(key);
    if (!was) {
      this.seenAt.set(key, { last: now, gap: 0, steady: 0 });
      return false;
    }
    const gap = now - was.last;
    was.steady = gap <= ROUTINE_MAX_MS && steadyAs(gap, was.gap) ? was.steady + 1 : 0;
    was.gap = gap;
    was.last = now;
    return was.steady >= 1;
  }
}
