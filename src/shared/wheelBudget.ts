// A wheel a screen forwards is a message its page could have forged. The board takes no more from one than a real
// wheel could give: each event's deltas bounded, and only so many events, and so much distance, in a short window.

import type { Wheel } from './input.ts';

/** A page of scrolling (deltaMode 2) is 800px in `normalizeWheel`, the most one real event comes to. */
export const MAX_WHEEL_DELTA = 800;
const WINDOW_MS = 100;
/** Far beyond a fast fling on a trackpad (about 5,000 px in 100 ms). */
const MAX_DISTANCE = 8000;
/** Ten times an uncoalesced 1000 Hz mouse: only there so a flood of empty wheels can't pile up. */
const MAX_EVENTS = 1000;

const bound = (v: number) => Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, v));

/** The wheel with its deltas bounded to what one real event could be. */
export const boundWheel = (w: Wheel): Wheel => ({ dx: bound(w.dx), dy: bound(w.dy), zoom: w.zoom });

/** How much forwarded wheel the board takes: the distance in a sliding window of recent events. */
export class WheelBudget {
  private recent: { at: number; distance: number }[] = [];
  private spent = 0;

  /** The wheel to apply, bounded, or null when this window has had all a real wheel could give. */
  take(w: Wheel, now: number): Wheel | null {
    while (this.recent.length && now - this.recent[0].at >= WINDOW_MS) this.spent -= this.recent.shift()?.distance ?? 0;
    const b = boundWheel(w);
    const distance = Math.abs(b.dx) + Math.abs(b.dy);
    if (this.recent.length >= MAX_EVENTS || this.spent + distance > MAX_DISTANCE) return null;
    this.recent.push({ at: now, distance });
    this.spent += distance;
    return b;
  }
}
