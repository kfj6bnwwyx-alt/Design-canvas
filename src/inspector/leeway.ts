// How long a held screen's animation loops may run when its page changes from outside them (lateFrames.ts). A tween
// started from a timer on a page whose animation library runs one loop for everything (GSAP's ticker), or a two-second
// progress bar started while held, would otherwise stop part-way, or never show, until someone points at the screen.
// So a change opens a window of `WINDOW_MS`, and each change meanwhile carries it on.
//
// A page that changes by itself without end, as a clock does every second, would keep it open for good, which is what
// holding is there to stop. Two limits:
// - A window kept open without a break for `MAX_RUN_MS` closes, and none opens again until the page has gone
//   `QUIET_MS` without changing. A clock, or anything changing every couple of seconds, gets one run and is then held
//   for good, so a loop that moves by the time between frames doesn't leap forward again and again. A lone change
//   turned away then waits only for the quiet the run left; a second one while it waits puts the quiet off. New
//   content (a row added to a list) waits for no quiet, only for the budget. A page whose
//   windows are closed early (its frames stand still between changes, lateFrames.ts) never runs that long, and is
//   bounded by the budget alone.
// - Every window is paid for out of a budget: `BUDGET_MS` to start with, filling again by `REFILL_PER_MINUTE`, and it
//   opens only with `MIN_OPEN_MS` in hand. A page changing every few seconds, with quiet between, so never held for
//   good, runs its loops at most that share of the time (about 13%), and an entrance or a dismissal now and then, the
//   case this is for, always finds enough for a fade of a few hundred milliseconds.
// What a page does at a steady period for a while (a clock, a poll) is taken out before it gets here (routine.ts), and
// a window the loop has finished with is closed early and what's left given back (lateFrames.ts); these bound the cost
// of whatever's left, whatever the page does, a timer that jitters included.

/** How long a window stays open after the page last changed: an entrance or a short animation finishes within it. */
export const WINDOW_MS = 2000;
/** The longest a window stays open without a break. */
export const MAX_RUN_MS = 5000;
/** How long the page must go without changing before a window opens again after one ran that long. */
export const QUIET_MS = 3000;
/** The most open time in hand. */
export const BUDGET_MS = 6000;
/** How much it fills up by, each minute. */
export const REFILL_PER_MINUTE = 8000;
/** The least it opens with: enough for an entrance of a few hundred milliseconds. */
export const MIN_OPEN_MS = 500;

export class Leeway {
  private until = Number.NEGATIVE_INFINITY;
  private budget = BUDGET_MS;
  private filled: number;
  private spent = 0;
  /** When the window now open opened. */
  private ranFrom = 0;
  /** When the page last changed. */
  private lastStir = Number.NEGATIVE_INFINITY;
  /** Whether a window ran its longest, and none opens until the page has been quiet. */
  private spentRun = false;
  /** Whether a change turned away after such a run is waiting for the quiet. */
  private waiting = false;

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

  /**
   * How long until a change turned away now could open a window: once the page has been quiet after a run, and there's
   * enough in hand. A change isn't dropped for coming too soon (lateFrames.ts tries it again then).
   */
  get wait(): number {
    const now = this.now();
    this.refill(now);
    const quiet = this.spentRun ? Math.max(0, this.lastStir + QUIET_MS - now) : 0;
    const funds = Math.max(0, ((MIN_OPEN_MS - this.budget) * 60_000) / REFILL_PER_MINUTE);
    return Math.max(quiet, funds);
  }

  /**
   * The page changed: open the window, or carry it on, as far as the limits go. When it closes, or null if shut.
   * `again` is a change turned away being tried again (lateFrames.ts), no change of its own. `grew` is new content (a
   * row added to a list, pageChanges.ts): it waits for no quiet after a run, only for the budget, so a list that keeps
   * growing beside a loop that never stands still is let in as the budget allows rather than held for good.
   */
  stir(again = false, grew = false): number | null {
    const now = this.now();
    this.refill(now);
    const quiet = now - this.lastStir >= QUIET_MS;
    if (this.spentRun && !quiet && !grew) {
      this.putOff(now, again);
      return this.closesAt(now);
    }
    this.lastStir = now;
    this.spentRun = false;
    this.waiting = false;
    const open = now < this.until;
    if (!open && this.budget < MIN_OPEN_MS) return null;
    if (!open) this.ranFrom = now;
    const from = open ? this.until : now;
    const end = Math.min(now + WINDOW_MS, this.ranFrom + MAX_RUN_MS);
    if (now + WINDOW_MS >= this.ranFrom + MAX_RUN_MS) this.spentRun = true;
    const grant = Math.min(Math.max(0, end - from), this.budget);
    this.budget -= grant;
    this.spent += grant;
    this.until = from + grant;
    return this.closesAt(now);
  }

  /**
   * Open the window for `ms`, or carry it on to `ms` from now, no later than `by`, paid for like any other, but not a
   * change of the page (lateFrames.ts looks in this way after closing a window early). False if it opens nothing.
   */
  look(ms: number, by: number): boolean {
    const now = this.now();
    this.refill(now);
    const from = Math.max(now, this.until);
    const to = Math.min(now + ms, by);
    if (to <= from) return now < this.until;
    if (this.budget < to - from) return false;
    // A look opened while shut starts a run of its own: a change in it isn't carrying on the window before.
    if (now >= this.until) this.ranFrom = now;
    this.budget -= to - from;
    this.spent += to - from;
    this.until = to;
    return true;
  }

  /** Time paid for that went unused after all (a look that saw nothing): back in hand, no more than was spent. */
  giveBack(ms: number): void {
    this.refill(this.now());
    const back = Math.min(ms, this.spent);
    this.spent -= back;
    this.budget = Math.min(BUDGET_MS, this.budget + back);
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

  /**
   * A change while a run that ran its longest holds the window shut. One alone after the run waits for the quiet the
   * run left (a fade a timer starts once a clock's first ticks have spent the run); a change while the run is still
   * open, or a second one while the first waits, is the page going on changing, and puts the quiet off.
   */
  private putOff(now: number, again: boolean): void {
    if (again) return;
    if (now < this.until || this.waiting) this.lastStir = now;
    else this.waiting = true;
  }

  private closesAt(now: number): number | null {
    return now < this.until ? this.until : null;
  }

  private refill(now: number): void {
    this.budget = Math.min(BUDGET_MS, this.budget + ((now - this.filled) * REFILL_PER_MINUTE) / 60_000);
    this.filled = now;
  }
}
