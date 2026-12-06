// Held frames let run for a while when a held page changes from outside its loops (pageChanges.ts), so what it starts
// then still plays: a tween on a page whose animation library runs one loop for everything (GSAP's ticker), an
// animation that takes longer than the second a chain runs before it counts as a loop. Without this, late content
// fades in only when someone points at the screen, and stays invisible until then. How long, and how often, is the
// leeway's (leeway.ts), so a page that changes without end is still held nearly all the time.
//
// It stands between the idle hold (idleMotion.ts) and the page's frame controls, which it holds and lets go as asked,
// and lets go itself for a window while held. Through the first `LONG_WINDOW_MS` of a window, and until the loop is
// kept again just after, it still says frames are held, so the *Paused* mark doesn't blink for a window too short to
// see the loop move. A window that runs longer lets the mark go, since the loop is visibly running, and it's shown
// again once the loop is kept. It goes too when the screen is in use, or when nothing is kept once a window is over.
//
// A window is closed early, and what's left of it given back to the budget, once the page's frames have changed the
// page in it and then gone `STILL_MS` without (a fade has finished), or when they haven't changed it at all in
// `BARE_MS` (a clock's tick, a ticker with nothing to tween). So a budget isn't spent on windows nobody's animation
// needs, and changes that come every few seconds each still get theirs. A loop that changes the page every frame keeps
// its windows to their full length; one drawn only on a canvas changes nothing the page can see, so its windows last
// `BARE_MS`.

/** How long after a window closes to wait for the loop to be kept again before saying nothing is. */
export const SETTLE_MS = 250;
/** How long a window runs before the mark goes. */
export const LONG_WINDOW_MS = 1000;
/** How long the page's frames go without changing it before a window they used is closed early. */
export const STILL_MS = 250;
/** How long a window stays open with the page's frames changing nothing in it at all. */
export const BARE_MS = 500;

import type { FrameControl } from './frameWrap.ts';
import { Leeway } from './leeway.ts';
import { PageChanges } from './pageChanges.ts';

/** Run `fn` in `ms`, returning what cancels it. */
export type Later = (fn: () => void, ms: number) => () => void;

export class LateFrames implements FrameControl {
  /** Whether the screen is idle and its frames are to be held. */
  private wanted = false;
  private cancelEnd: (() => void) | null = null;
  /** Whether to say frames are held whatever's kept: through a window opened while something was. */
  private heldThrough = false;
  private cancelSettle: (() => void) | null = null;
  private cancelLong: (() => void) | null = null;
  /** Whether the page's frames have changed it in the window now open, and when they last did. */
  private used = false;
  private movedAt = 0;
  private cancelStill: (() => void) | null = null;
  private cancelBare: (() => void) | null = null;
  private cancelRetry: (() => void) | null = null;
  private tell: (held: boolean) => void = () => {};

  constructor(
    private readonly frames: FrameControl,
    private readonly leeway: Leeway,
    private readonly changes: { watch(on: boolean): void },
    private readonly later: Later,
    private readonly now: () => number = () => performance.now(),
  ) {
    frames.onChange(() => this.changed());
  }

  hold(): void {
    this.wanted = true;
    this.changes.watch(true);
    if (!this.leeway.open) this.frames.hold();
  }

  release(): void {
    this.wanted = false;
    this.changes.watch(false);
    this.stopEnd();
    this.stopUse();
    this.stopRetry();
    this.leeway.close();
    this.frames.release();
    this.stopHolding();
  }

  /** The page changed from outside its loops: let them run until the window closes. */
  readonly stir = (): void => {
    if (!this.wanted) return;
    const wasOpen = this.leeway.open;
    if (this.leeway.stir() === null) {
      this.retryLater();
      return;
    }
    this.stopRetry();
    this.stopSettle();
    if (!wasOpen) {
      this.heldThrough ||= this.frames.held();
      this.frames.release();
      this.stopLong();
      if (this.heldThrough) this.cancelLong = this.later(this.ranLong, LONG_WINDOW_MS);
      this.watchUse();
    }
    this.endLater();
  };

  /** The page's frames changed it (pageChanges.ts): while a window is open, it's in use until they stop. */
  readonly moved = (): void => {
    if (!this.wanted || !this.leeway.open) return;
    this.used = true;
    this.movedAt = this.now();
    this.cancelStill ??= this.later(this.still, STILL_MS);
  };

  held(): boolean {
    return this.heldThrough || this.frames.held();
  }

  onChange(fn: (held: boolean) => void): void {
    this.tell = fn;
  }

  onFrame(fn: Parameters<FrameControl['onFrame']>[0]): void {
    this.frames.onFrame(fn);
  }

  frame(cb: FrameRequestCallback): number {
    return this.frames.frame(cb);
  }

  /** A change came too soon after a run, or with too little in hand: try it again once one could open. */
  private retryLater(): void {
    this.cancelRetry ??= this.later(this.retry, Math.max(this.leeway.wait, 50));
  }

  private readonly retry = (): void => {
    this.cancelRetry = null;
    this.stir();
  };

  private stopRetry(): void {
    this.cancelRetry?.();
    this.cancelRetry = null;
  }

  /** A window just opened: close it early once its frames are done with it, or if they never use it. */
  private watchUse(): void {
    this.stopUse();
    this.used = false;
    this.cancelBare = this.later(this.bare, BARE_MS);
  }

  private readonly still = (): void => {
    this.cancelStill = null;
    if (!this.leeway.open) return;
    const since = this.now() - this.movedAt;
    if (since < STILL_MS) this.cancelStill = this.later(this.still, STILL_MS - since);
    else this.closeEarly();
  };

  private readonly bare = (): void => {
    this.cancelBare = null;
    if (this.leeway.open && !this.used) this.closeEarly();
  };

  /** Shut the window, giving back what's left of it, and hold again as when it runs out. */
  private closeEarly(): void {
    this.leeway.close();
    this.stopEnd();
    this.end();
  }

  private stopUse(): void {
    this.cancelStill?.();
    this.cancelStill = null;
    this.cancelBare?.();
    this.cancelBare = null;
  }

  private endLater(): void {
    this.stopEnd();
    this.cancelEnd = this.later(this.end, this.leeway.left);
  }

  private readonly end = (): void => {
    this.cancelEnd = null;
    if (!this.wanted) return;
    // A timer that came a little early.
    if (this.leeway.open) {
      this.endLater();
      return;
    }
    this.stopLong();
    this.stopUse();
    this.frames.hold();
    if (this.heldThrough) this.cancelSettle = this.later(this.settled, SETTLE_MS);
  };

  /** A window still open after `LONG_WINDOW_MS`: the loop is visibly running. */
  private readonly ranLong = (): void => {
    this.cancelLong = null;
    if (this.leeway.open) this.stopHolding();
  };

  private stopLong(): void {
    this.cancelLong?.();
    this.cancelLong = null;
  }

  /** Once the loop has had time to be kept again: say what's held. */
  private readonly settled = (): void => {
    this.cancelSettle = null;
    this.stopHolding();
  };

  private stopHolding(): void {
    this.stopSettle();
    this.stopLong();
    if (!this.heldThrough) return;
    this.heldThrough = false;
    this.changed();
  }

  private stopSettle(): void {
    this.cancelSettle?.();
    this.cancelSettle = null;
  }

  private changed(): void {
    this.tell(this.held());
  }

  private stopEnd(): void {
    this.cancelEnd?.();
    this.cancelEnd = null;
  }
}

const later: Later = (fn, ms) => {
  const timer = setTimeout(fn, ms);
  return () => clearTimeout(timer);
};

/** The page's frame controls, let run for a while when the page changes while held; null with none to hold. */
export function withLeeway(frames: FrameControl | null): LateFrames | null {
  if (!frames) return null;
  const changes = new PageChanges(
    () => late.stir(),
    () => late.moved(),
  );
  const late = new LateFrames(frames, new Leeway(() => performance.now()), changes, later);
  frames.onFrame(changes.frame);
  return late;
}
