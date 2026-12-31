// Whether each screen's page has an inspector answering. The shell sends a screen elsewhere itself, and then knows
// it's gone quiet; but a page can navigate itself, to a text file, a PDF or an image, where no inspector starts, and
// then nothing says so. So every load of a screen's iframe expects the inspector's `ready` for it, before the load
// event (a page's inspector starts when the page is parsed, ahead of its images) or soon after: a load that hears
// nothing makes the screen silent, as if it had left, and the board takes the pointer from it (`is-unheard`).

/** How long after a load the inspector may still be heard from, on a slow page or a slow machine. */
export const HEAR_WITHIN_MS = 1500;

export class FrameHearing {
  /** Screens whose inspector answered since their last load, for the next. */
  private answered = new Set<string>();
  /** Screens whose load gave up waiting: a `ready` after that is the same load's, late, not the next one's early. */
  private lapsed = new Set<string>();
  private waiting = new Map<string, ReturnType<typeof setTimeout>>();
  /** Silent screens the person said to use anyway, until their next load. */
  private through = new Set<string>();
  /** Hash moves the shell sent whose loads haven't fired yet. */
  private within = new Map<string, number>();
  private silent: (frameId: string) => void = () => {};
  private readonly listeners = new Set<() => void>();

  /** Told whenever a screen goes deaf or is heard again, for what shows it (`DeafMark`). */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The screen's last load gave up waiting for an inspector and none has answered since: its page isn't answering. */
  isDeaf(frameId: string): boolean {
    return this.lapsed.has(frameId);
  }

  /** The person lets the pointer through to a silent screen's page, or takes that back. */
  letThrough(frameId: string, on: boolean): void {
    if (on) this.through.add(frameId);
    else this.through.delete(frameId);
    this.changed();
  }

  isLetThrough(frameId: string): boolean {
    return this.through.has(frameId);
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }

  onSilent(listener: (frameId: string) => void): void {
    this.silent = listener;
  }

  /** The screen's inspector said it's ready. */
  heard(frameId: string): void {
    this.within.delete(frameId);
    const timer = this.waiting.get(frameId);
    // Late, for the load already waiting on it.
    if (timer !== undefined) {
      clearTimeout(timer);
      this.waiting.delete(frameId);
      return;
    }
    // Late, after the wait ran out: it answers that load, and says nothing of the next.
    if (this.lapsed.delete(frameId)) {
      this.changed();
      return;
    }
    this.answered.add(frameId);
  }

  /**
   * The screen's page said where it is now (`navigated`). A page that says where it is, is there: a load still waiting
   * on its inspector stops waiting. Nothing is kept for the next load (a move the shell sends itself is `movingWithin`).
   */
  alive(frameId: string): void {
    const timer = this.waiting.get(frameId);
    if (timer === undefined) return;
    clearTimeout(timer);
    this.waiting.delete(frameId);
  }

  /**
   * The shell is sending the screen's page to another #hash of the same document. The browser fires the iframe's load
   * event for that (a move made from another origin), with no `ready` to come, and the page's `navigated` may get here
   * first as well as after: so that load isn't waited on. A new page's `ready` forgets the moves before it.
   */
  movingWithin(frameId: string): void {
    this.within.set(frameId, (this.within.get(frameId) ?? 0) + 1);
  }

  /** Whether this load is one of those moves', counted off. */
  private wasWithin(frameId: string): boolean {
    const due = this.within.get(frameId);
    if (due === undefined) return false;
    if (due > 1) this.within.set(frameId, due - 1);
    else this.within.delete(frameId);
    return true;
  }

  /** The screen left the board: no load of it is waited for, and what was so of its page isn't of the next. */
  forget(frameId: string): void {
    clearTimeout(this.waiting.get(frameId));
    this.waiting.delete(frameId);
    this.answered.delete(frameId);
    this.within.delete(frameId);
    const wasThrough = this.through.delete(frameId);
    if (this.lapsed.delete(frameId) || wasThrough) this.changed();
  }

  /** The screen's iframe loaded a document. */
  loaded(frameId: string): void {
    if (this.wasWithin(frameId)) return;
    const wasThrough = this.through.delete(frameId);
    if (this.lapsed.delete(frameId) || wasThrough) this.changed();
    if (this.answered.delete(frameId)) return;
    clearTimeout(this.waiting.get(frameId));
    this.waiting.set(
      frameId,
      setTimeout(() => {
        this.waiting.delete(frameId);
        this.lapsed.add(frameId);
        this.changed();
        this.silent(frameId);
      }, HEAR_WITHIN_MS),
    );
  }
}

/** The one the shell keeps. */
export const frameHearing = new FrameHearing();
