// What's held in a screen nobody is using: its endless CSS motion and silent looping video (motion.ts), and once the
// page has loaded and settled, its animation frames (frameHold.ts). Held only while the shell allows it, let go the
// moment the screen is in use, and whether anything is held now is reported, for the mark on the screen's name bar.

import type { FrameControl } from './frameWrap.ts';

/** How long after the page's load event before its frames are held: a page drawing itself in gets to finish. */
export const SETTLE_MS = 1500;

/** Whether the page loaded at least `SETTLE_MS` ago. */
export function pageSettled(): boolean {
  if (document.readyState !== 'complete') return false;
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  return !nav || (nav.loadEventEnd > 0 && performance.now() - nav.loadEventEnd >= SETTLE_MS);
}

interface CssHold {
  readonly holding: boolean;
  hold(): void;
  release(): void;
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

  /** Say what's held now even if it hasn't changed: the board clears a screen's mark when its page loads. */
  readonly retell = (): void => {
    this.told = !this.told;
    this.tell();
  };

  private hold(): void {
    this.css.hold();
    if (this.framesHeld || !this.frames || !this.settled()) return;
    this.framesHeld = true;
    this.frames.hold();
  }

  private release(): void {
    this.css.release();
    if (!this.framesHeld) return;
    this.framesHeld = false;
    this.frames?.release();
  }

  private tell(): void {
    const held = this.css.holding || !!this.frames?.held();
    if (held === this.told) return;
    this.told = held;
    this.report(held);
  }
}
