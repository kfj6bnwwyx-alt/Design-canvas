// What's held in a screen nobody is using: its endless CSS motion and silent looping video (motion.ts), and once the
// page has loaded and settled, its animation frames (frameHold.ts). Held only while the shell allows it, let go the
// moment the screen is in use, and whether anything is held now is reported, for the mark on the screen's name bar.

import { framesMayHold, loadedAt } from './arrival.ts';
import { attempt } from './attempt.ts';
import type { FrameControl } from './frameWrap.ts';

/**
 * Whether the page has had `ARRIVE_CAP` after its load event (arrival.ts) before its frames are held: a page drawing
 * itself in from frames, a counter or an entrance sequence, gets to finish, and only then is what still runs a loop.
 */
export function pageSettled(frames?: Pick<FrameControl, 'ranFor'> | null, win: Window = window): boolean {
  if (win.document.readyState !== 'complete') return false;
  const at = loadedAt(win.performance);
  return at === null
    ? false
    : framesMayHold(true, win.performance.now() - at, frames ? (frames.ranFor?.() ?? null) : undefined);
}

interface CssHold {
  readonly holding: boolean;
  hold(): void;
  release(): void;
}

/** Two holds as one, each let go whatever the other's throws. */
export function together(a: CssHold, b: CssHold): CssHold {
  return {
    get holding() {
      return a.holding || b.holding;
    },
    hold() {
      attempt(() => a.hold(), undefined);
      attempt(() => b.hold(), undefined);
    },
    release() {
      attempt(() => a.release(), undefined);
      attempt(() => b.release(), undefined);
    },
  };
}

export class IdleMotion {
  private allowed = true;
  private holding = false;
  private framesHeld = false;
  private told = false;

  constructor(
    private readonly css: CssHold,
    private readonly frames: FrameControl | null,
    private readonly settled: () => boolean,
    private readonly report: (held: boolean) => void,
  ) {
    frames?.onChange(() => this.tell());
  }

  // Arrow functions, so each can be handed on alone.
  /** The shell's say: false lets every screen move. */
  readonly allow = (hold: boolean): void => {
    this.allowed = hold;
  };

  /** Per tick of the redraw loop: act only when the answer changes. */
  readonly sync = (inUse: boolean): void => {
    const hold = this.allowed && !inUse;
    if (hold === this.holding) return;
    this.holding = hold;
    if (hold) this.hold();
    else this.release();
    this.tell();
  };

  /** Now and then: hold motion that started since, and frames once the page has settled. */
  readonly sweep = (): void => {
    if (this.holding) this.hold();
    this.tell();
  };

  /** What the hold beside the frames' holds may have changed by itself: a frame inside the page (innerMotion.ts). */
  readonly changed = (): void => this.tell();

  /** Say what's held now even if it hasn't changed: the board clears a screen's mark when its page loads. */
  readonly retell = (): void => {
    this.told = !this.told;
    this.tell();
  };

  // CSS motion and frames apart, frames' own first, so what the page throws holding or letting go of its CSS motion
  // (motion.ts) never leaves frames held.
  private hold(): void {
    attempt(() => this.css.hold(), undefined);
    if (this.framesHeld || !this.frames || !attempt(this.settled, false)) return;
    this.framesHeld = true;
    this.frames.hold();
  }

  private release(): void {
    if (this.framesHeld) {
      this.framesHeld = false;
      this.frames?.release();
    }
    attempt(() => this.css.release(), undefined);
  }

  private tell(): void {
    const held = this.css.holding || !!this.frames?.held();
    if (held === this.told) return;
    this.told = held;
    this.report(held);
  }
}

/**
 * One tick of the redraw loop, then whether to hold motion: decided even when the redraw throws, and a screen whose use
 * can't be read (the page's own code in the way) counts as in use, so it's never left held.
 */
export function redrawThenSync(redraw: () => void, sync: (inUse: boolean) => void, inUse: () => boolean): void {
  try {
    redraw();
  } finally {
    sync(attempt(inUse, true));
  }
}
