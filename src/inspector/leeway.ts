// How long a held screen's animation loops may run when its page changes from outside them (lateFrames.ts). A tween
// started from a timer on a page whose animation library runs one loop for everything (GSAP's ticker), or a two-second
// progress bar started while held, would otherwise stop part-way, or never show, until someone points at the screen.
// So a change opens a window of `WINDOW_MS`, and each change meanwhile carries it on.
//
// A page that changes by itself without end, as a clock does every second, would keep it open for good, which is what
// holding is there to stop. So the window is paid for out of a budget: `BUDGET_MS` to start with, filling again by
// `REFILL_PER_MINUTE`, and it opens only with `MIN_OPEN_MS` in hand. However a page changes, its loops run at most
// that share of the time while nobody uses its screen (under 7% after the first few seconds), and an entrance now and
// then, the case this is for, always finds enough. Telling a clock from an entrance by how regularly it changes was
// the other way; a budget bounds the cost whatever the page does, and can't be fooled by a timer that jitters.

/** How long a window stays open after the page last changed: an entrance or a short animation finishes within it. */
export const WINDOW_MS = 2000;
/** The most open time in hand. */
export const BUDGET_MS = 4000;
/** How much it fills up by, each minute. */
export const REFILL_PER_MINUTE = 4000;
/** The least it opens with: enough for an entrance of a few hundred milliseconds. */
export const MIN_OPEN_MS = 500;

export class Leeway {
  private until = Number.NEGATIVE_INFINITY;
  private budget = BUDGET_MS;
  private filled: number;
  private spent = 0;

  constructor(private readonly now: () => number) {
    this.filled = now();
  }

  /** Whether the window is open now. */
  get open(): boolean {
    return this.now() < this.until;
  }

  /** How long until it closes; 0 if shut. */
  get left(): number {
    return Math.max(0, this.until - this.now());
  }

  /** How long it has been open, all told. */
  get openFor(): number {
    return this.spent;
  }

  /** The page changed: open the window, or carry it on, as far as the budget goes. When it closes, or null if shut. */
  stir(): number | null {
    const now = this.now();
    this.refill(now);
    const open = now < this.until;
    if (!open && this.budget < MIN_OPEN_MS) return null;
    const from = open ? this.until : now;
    const grant = Math.min(Math.max(0, now + WINDOW_MS - from), this.budget);
    this.budget -= grant;
    this.spent += grant;
    this.until = from + grant;
    return now < this.until ? this.until : null;
  }

  /** The screen is in use: shut the window, and give back what's left of it. */
  close(): void {
    const left = this.until - this.now();
    if (left > 0) {
      this.budget = Math.min(BUDGET_MS, this.budget + left);
      this.spent -= left;
    }
    this.until = Number.NEGATIVE_INFINITY;
  }

  private refill(now: number): void {
    this.budget = Math.min(BUDGET_MS, this.budget + ((now - this.filled) * REFILL_PER_MINUTE) / 60_000);
    this.filled = now;
  }
}
