// A staircase: the screen is made as tall as its page, and the page grows again by about as much, soon after, and again.
// A page that sizes itself to its window does that every time, and one that grows by itself in equal steps does it by
// chance, so one such growth is nothing and each one after another makes a staircase. Nothing is decided by it but a
// question (screenWatch.ts): it is what makes a page worth asking, and what the answer to a move of ours is compared with.

import type { Reading } from './fit.ts';

// A growth this small is rounding.
const TOLERANCE = 1;
// Content that grows by less or more than this per pixel the screen was moved is something else changing.
export const MIN_RATIO = 0.2;
export const MAX_RATIO = 3;
/** The longest a growth is taken to be the answer to a move of the screen's own, in ms. */
export const STAIR_WITHIN = 9000;
/** Growth this soon after a press in the screen is the person's doing, not the page's answer to a move, in ms. */
export const INPUT_WITHIN = 1000;
/** Two readings of the same press's time that are this close, in ms, are of the one press. */
const SAME_PRESS = 20;

/** What `read` needs to know of the board. */
export interface StairContext {
  now: number;
  /** When someone last pressed in this screen, by the same clock as `now`; undefined for never. */
  inputAt?: number;
  /** The screen is left where it stands for someone using it: a press goes on with that, and doesn't end it. */
  holding?: boolean;
}

const same = (a: number, b: number) => Math.abs(a - b) <= TOLERANCE;

/** Whether a page grew by about as much as the screen was moved. */
export function answersMove(grew: number, step: number): boolean {
  if (step <= 0 || grew <= TOLERANCE) return false;
  const ratio = grew / step;
  return ratio >= MIN_RATIO && ratio <= MAX_RATIO;
}

export class Stairs {
  /** How many of the screen's own moves in a row were answered by the page growing by about as much. */
  count = 0;
  /** The longest the page took to answer, in ms. */
  period = 0;
  /** How much the page grew per pixel the screen was moved, the last time it did. */
  ratio = 1;
  /** How long the page took to be measured at the new height of the screen, in ms. */
  latency = 0;
  /** When the screen was last moved, and by how much. */
  private at?: number;
  private step = 0;
  /** The press whose growth was taken for the person's. */
  private inputTaken?: number;
  /** A staircase a question was cut short on, which the person's first press doesn't end. */
  private carried = 0;

  reset(): void {
    this.count = 0;
    this.period = 0;
    this.ratio = 1;
    this.latency = 0;
    this.at = undefined;
    this.step = 0;
    this.inputTaken = undefined;
    this.carried = 0;
  }

  /**
   * A question on a staircase was cut short by someone using the screen: the staircase goes on, and the growth that a
   * press brings next is taken for one more step of it, as it is when a menu opens on a page that follows its window.
   */
  carry(count: number): void {
    this.count = count;
    this.carried = count + 1;
  }

  /** The staircase is over: asked about, or the person's. */
  clear(): void {
    this.count = 0;
  }

  /** The screen was moved by `step` px (a move of its own, answered by the page like any other). */
  moved(now: number, step: number): void {
    this.at = now;
    this.step = step;
  }

  /** How long the page took to be measured after the screen's last move. */
  measure(prev: Reading | undefined, next: Reading, now: number): void {
    if (prev && prev.viewport !== next.viewport && this.at !== undefined) this.latency = now - this.at;
  }

  private sameAs(at: number): boolean {
    return this.inputTaken !== undefined && Math.abs(at - this.inputTaken) <= SAME_PRESS;
  }

  /** The first growth after a press is the person's: it ends a staircase, and isn't a step of one. */
  private pressed(ctx: StairContext): boolean {
    const at = ctx.inputAt;
    // The same press is given as a clock reading that differs by a millisecond or so from one call to the next.
    if (at === undefined || this.sameAs(at) || ctx.now - at > INPUT_WITHIN) return false;
    this.inputTaken = at;
    return true;
  }

  /** The page measured itself again: whether that was the answer to the screen's last move. */
  read(prev: Reading | undefined, next: Reading, ctx: StairContext): void {
    if (!prev || prev.layer || next.layer) return;
    const grew = next.height - prev.height;
    if (grew > TOLERANCE && !ctx.holding && this.pressed(ctx)) {
      this.count = this.carried;
      this.carried = 0;
      this.at = undefined;
      return;
    }
    if (grew > TOLERANCE) this.carried = 0;
    const at = this.at;
    if (at === undefined) return;
    // The page measured itself at the screen's new height and found nothing yet: it may still answer.
    if (prev.viewport !== next.viewport && same(grew, 0)) return;
    if (!answersMove(grew, this.step) || ctx.now - at > STAIR_WITHIN) {
      this.count = 0;
      return;
    }
    this.count++;
    this.ratio = grew / this.step;
    this.period = Math.max(this.period, ctx.now - at);
    this.at = undefined;
  }
}
