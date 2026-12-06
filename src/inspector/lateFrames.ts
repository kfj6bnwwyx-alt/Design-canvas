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

/** How long after a window closes to wait for the loop to be kept again before saying nothing is. */
export const SETTLE_MS = 250;
/** How long a window runs before the mark goes. */
export const LONG_WINDOW_MS = 1000;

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
  private tell: (held: boolean) => void = () => {};

  constructor(
    private readonly frames: FrameControl,
    private readonly leeway: Leeway,
    private readonly changes: { watch(on: boolean): void },
    private readonly later: Later,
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
    this.leeway.close();
    this.frames.release();
    this.stopHolding();
  }

  /** The page changed from outside its loops: let them run until the window closes. */
  readonly stir = (): void => {
    if (!this.wanted) return;
    const wasOpen = this.leeway.open;
    if (this.leeway.stir() === null) return;
    this.stopSettle();
    if (!wasOpen) {
      this.heldThrough ||= this.frames.held();
      this.frames.release();
      this.stopLong();
      if (this.heldThrough) this.cancelLong = this.later(this.ranLong, LONG_WINDOW_MS);
    }
    this.endLater();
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
  const changes = new PageChanges(() => late.stir());
  const late = new LateFrames(frames, new Leeway(() => performance.now()), changes, later);
  frames.onFrame(changes.frame);
  return late;
}
