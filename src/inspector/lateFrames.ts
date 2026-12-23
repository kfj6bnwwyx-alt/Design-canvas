// Held frames let run for a while when a held page changes from outside its loops (pageChanges.ts), so what it starts
// then still plays: a tween on a page whose animation library runs one loop for everything (GSAP's ticker), an
// animation that takes longer than the second a chain runs before it counts as a loop. Without this, late content
// fades in only when someone points at the screen, and stays invisible until then. How long, and how often, is the
// leeway's (leeway.ts), so a page that changes without end is still held nearly all the time.
//
// It stands between the idle hold (idleMotion.ts) and the page's frame controls, which it holds and lets go as asked,
// and lets go itself for a window while held. Through the first `LONG_WINDOW_MS` of a window, and until the loop is
// kept again just after, it still says frames are held, so the *Loops paused* mark doesn't blink for a window too short to
// see the loop move. A window that runs longer lets the mark go, since the loop is visibly running, and it's shown
// again once the loop is kept. It goes too when the screen is in use, or when nothing is kept once a window is over.
//
// A window is closed early, and what's left of it given back to the budget, once the page's frames have changed the
// page in it and then gone `STILL_MS` without (a fade has finished), or when they haven't changed it at all in
// `BARE_MS` (a clock's tick, a ticker with nothing to tween). So a budget isn't spent on windows nobody's animation
// needs, and changes that come every few seconds each still get theirs. A loop that changes the page every frame keeps
// its windows to their full length; one drawn only on a canvas changes nothing the page can see, so its windows last
// `BARE_MS`.
//
// A sequence stands still between its steps (a stagger, a timeline with a gap, a tween with a delay after another), so
// a window closed early would never see its next step. So until the window would have ended, the frames are let run
// for `LOOK_MS` every `LOOK_GAP_MS`, out of the same budget; a look that sees them change the page carries on as the
// window did, until they stand still again. A look never spends what the next change needs to open (`MIN_OPEN_MS`):
// with little in hand, an entrance the page is sure to make comes before a step it might. A look that sees nothing
// is given back, as what's left of a window closed early is, while there's plenty in hand (`GIVE_BACK_ABOVE_MS`): so a
// page whose changes each end in a finished fade (a chat) spends no more on looks than it did without them, until it
// runs the budget low, and from then on pays for every one, so it runs no more than the budget refills. `EMPTY_LOOKS`
// looks in a row that see nothing end it, so a fade with nothing after it costs two looks, and a gap of up to about a
// second between steps is still seen across.

/** How long after a window closes to wait for the loop to be kept again before saying nothing is. */
const SETTLE_MS = 250;
/** How long a window runs before the mark goes. */
export const LONG_WINDOW_MS = 1000;
/** How long the page's frames go without changing it before a window they used is closed early. */
export const STILL_MS = 120;
/** How long a window stays open with the page's frames changing nothing in it at all. */
export const BARE_MS = 500;
/** How long a look after a window closed early lets the frames run. */
export const LOOK_MS = 50;
/** How long the frames are held between looks: under the half second after which GSAP takes a pause as lag. */
export const LOOK_GAP_MS = 400;
/** How many looks in a row that see nothing end the looking. */
export const EMPTY_LOOKS = 2;
/** Below this in hand, a look that saw nothing is paid for after all, so a page that keeps the budget dry runs no more than it refills. */
const GIVE_BACK_ABOVE_MS = BUDGET_MS / 2;

import type { FrameControl } from './frameWrap.ts';
import { BUDGET_MS, Leeway, MIN_OPEN_MS } from './leeway.ts';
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
  /** Until when to look in after a window closed early. */
  private lookUntil = 0;
  private cancelLook: (() => void) | null = null;
  /** Looks in a row that have seen nothing. */
  private emptyLooks = 0;
  /** What the look now open was paid, while it has seen nothing. */
  private lookPaid = 0;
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
    this.stopLooking();
    this.leeway.close();
    this.frames.release();
    this.stopHolding();
  }

  /** The page changed from outside its loops: let them run until the window closes. */
  readonly stir = (grew = false): void => this.open(false, grew);

  /** Whether a change turned away and waiting to be tried again was new content. */
  private retryGrew = false;

  /** Open or carry on the window for a change (`grew` if new content), or for one turned away being tried `again`. */
  private open(again: boolean, grew: boolean): void {
    if (!this.wanted) return;
    const wasOpen = this.leeway.open;
    this.retryGrew ||= grew;
    if (this.leeway.stir(again, this.retryGrew) === null) {
      this.retryLater();
      return;
    }
    this.stopRetry();
    this.stopLooking();
    this.stopSettle();
    if (!wasOpen) {
      this.heldThrough ||= this.frames.held();
      this.frames.release();
      this.stopLong();
      if (this.heldThrough) this.cancelLong = this.later(this.ranLong, LONG_WINDOW_MS);
      this.watchUse();
    }
    this.endLater();
  }

  /** The page's frames changed it (pageChanges.ts): while a window is open, it's in use until they stop. */
  readonly moved = (): void => {
    if (!this.wanted || !this.leeway.open) return;
    this.used = true;
    this.movedAt = this.now();
    this.cancelStill ??= this.later(this.still, STILL_MS);
    // In a look: it was used, and is carried on while they move.
    if (this.movedAt >= this.lookUntil) return;
    this.emptyLooks = 0;
    this.lookPaid = 0;
    if (this.leeway.look(STILL_MS, this.lookUntil)) this.endLater();
  };

  held(): boolean {
    return this.heldThrough || this.frames.held();
  }

  onChange(fn: (held: boolean) => void): void {
    this.tell = fn;
  }

  ranFor(): number | null {
    return this.frames.ranFor?.() ?? null;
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
    this.open(true, false);
  };

  private stopRetry(): void {
    this.retryGrew = false;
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
    else {
      this.lookUntil = Math.max(this.lookUntil, this.now() + this.leeway.left);
      this.emptyLooks = 0;
      this.closeEarly();
    }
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
    this.giveBackLook();
    if (!this.lookLater()) this.settleLater();
  };

  private settleLater(): void {
    if (this.heldThrough) this.cancelSettle = this.later(this.settled, SETTLE_MS);
  }

  /** Whether there's time for another look before the window would have ended; one is set if so. */
  private lookLater(): boolean {
    // The last one just before the window would have ended, so a step starting late in it is still seen.
    const wait = Math.min(LOOK_GAP_MS, this.lookUntil - this.now() - LOOK_MS);
    if (this.emptyLooks >= EMPTY_LOOKS || wait <= 0) {
      this.lookUntil = 0;
      return false;
    }
    this.cancelLook = this.later(this.look, wait);
    return true;
  }

  /** Let the frames run a moment, to see whether what the window was for has more to do. */
  private readonly look = (): void => {
    this.cancelLook = null;
    if (!this.wanted || this.leeway.open) return;
    // A look is a guess that more is coming: never one that leaves too little for the next change to open.
    if (this.leeway.budgetLeft < MIN_OPEN_MS + LOOK_MS || !this.leeway.look(LOOK_MS, this.lookUntil)) {
      this.lookUntil = 0;
      this.settleLater();
      return;
    }
    this.emptyLooks++;
    this.lookPaid = this.leeway.left;
    this.heldThrough ||= this.frames.held();
    this.frames.release();
    this.endLater();
  };

  /**
   * A look that saw nothing cost no more than its frames: what it was paid goes back, as a window closed early's does,
   * while there's plenty in hand.
   */
  private giveBackLook(): void {
    if (this.lookPaid && this.leeway.budgetLeft >= GIVE_BACK_ABOVE_MS) this.leeway.giveBack(this.lookPaid);
    this.lookPaid = 0;
  }

  private stopLooking(): void {
    this.cancelLook?.();
    this.cancelLook = null;
    this.lookUntil = 0;
    this.lookPaid = 0;
  }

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

/** A page's frame controls, let run for a while when its document changes while held; null with none to hold. */
export function withLeeway(frames: FrameControl | null, doc: Document = document): LateFrames | null {
  if (!frames) return null;
  const changes = new PageChanges(
    (grew) => late.stir(grew),
    () => late.moved(),
    undefined,
    doc,
  );
  const late = new LateFrames(frames, new Leeway(() => performance.now()), changes, later);
  frames.onFrame(changes.frame);
  return late;
}
