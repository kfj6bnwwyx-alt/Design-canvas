// How long a held screen's animation loops may run when its page changes from outside them (lateFrames.ts). A tween
// started from a timer on a page whose animation library runs one loop for everything (GSAP's ticker), or a two-second
// progress bar started while held, would otherwise stop part-way, or never show, until someone points at the screen.
// So a change opens a window of `WINDOW_MS`, and each change meanwhile carries it on.
//
// A page that changes by itself without end, as a clock does every second, would keep it open for good, which is what
// holding is there to stop. Two limits:
// - A window kept open without a break for `MAX_RUN_MS` closes, and none opens again until the page has gone
//   `QUIET_MS` without changing. A clock, or anything changing every couple of seconds, gets one run and is then held
//   for good, so a loop that moves by the time between frames doesn't leap forward again and again.
// - Every window is paid for out of a budget: `BUDGET_MS` to start with, filling again by `REFILL_PER_MINUTE`, and it
//   opens only with `MIN_OPEN_MS` in hand. A window opens as long as what's in hand beyond `RESERVE_MS`,
//   between `MIN_OPEN_MS` and `WINDOW_MS` (each change while it's open carries it on as far), so changes that come often (a chat's messages every two seconds) each still
//   get enough for their entrance rather than the first few taking it all. A page changing every few seconds, with
//   quiet between, so never held for good, runs its loops at most that share of the time (about 13%), and an entrance or a dismissal now and then, the
//   case this is for, always finds enough for a fade of a few hundred milliseconds.
// What a page does at a steady period (a clock, a poll) is taken out before it gets here (routine.ts); these bound the
// cost of whatever's left, whatever the page does, a timer that jitters included.

/** How long a window stays open after the page last changed: an entrance or a short animation finishes within it. */
export const WINDOW_MS = 2000;
/** The longest a window stays open without a break. */
export const MAX_RUN_MS = 4000;
/** How long the page must go without changing before a window opens again after one ran that long. */
export const QUIET_MS = 3000;
/** The most open time in hand. */
export const BUDGET_MS = 6000;
/** How much it fills up by, each minute. */
export const REFILL_PER_MINUTE = 8000;
/** The least it opens with: enough for an entrance of a few hundred milliseconds. */
export const MIN_OPEN_MS = 500;
/** What a window leaves in hand, as far as it can, for the changes after it. */
export const RESERVE_MS = 3000;

export class Leeway {
  private until = Number.NEGATIVE_INFINITY;
  private budget = BUDGET_MS;
  private filled: number;
  private spent = 0;
  /** When the window now open opened. */
  private ranFrom = 0;
  /** How long it opened for, and how far each change while it's open carries it on. */
  private length = WINDOW_MS;
  /** When the page last changed. */
  private lastStir = Number.NEGATIVE_INFINITY;
  /** Whether a window ran its longest, and none opens until the page has been quiet. */
  private spentRun = false;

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

  /** What's in hand. */
  get budgetLeft(): number {
    this.refill(this.now());
    return this.budget;
  }

  /** The page changed: open the window, or carry it on, as far as the limits go. When it closes, or null if shut. */
  stir(): number | null {
    const now = this.now();
    this.refill(now);
    const quiet = now - this.lastStir >= QUIET_MS;
    this.lastStir = now;
    if (this.spentRun && !quiet) return this.closesAt(now);
    this.spentRun = false;
    const open = now < this.until;
    if (!open && this.budget < MIN_OPEN_MS) return null;
    if (!open) {
      this.ranFrom = now;
      this.length = this.opening();
    }
    const from = open ? this.until : now;
    const end = Math.min(now + this.length, this.ranFrom + MAX_RUN_MS);
    if (end >= this.ranFrom + MAX_RUN_MS) this.spentRun = true;
    const grant = Math.min(Math.max(0, end - from), this.budget);
    this.budget -= grant;
    this.spent += grant;
    this.until = from + grant;
    return this.closesAt(now);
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

  /** How long a window opening now is to be: what's in hand beyond the reserve, within bounds. */
  private opening(): number {
    return Math.min(WINDOW_MS, Math.max(MIN_OPEN_MS, this.budget - RESERVE_MS));
  }

  private closesAt(now: number): number | null {
    return now < this.until ? this.until : null;
  }

  private refill(now: number): void {
    this.budget = Math.min(BUDGET_MS, this.budget + ((now - this.filled) * REFILL_PER_MINUTE) / 60_000);
    this.filled = now;
  }
}
