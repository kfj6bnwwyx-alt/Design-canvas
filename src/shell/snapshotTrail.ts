// The way back after a link followed on last-seen snapshots (SPEC.md, "Last-seen snapshots"): the pages a screen was
// taken from, one for each link followed while the app is down, and the page its live page is owed once the app is back.
// View state only: never saved, no step of undo's, and gone when the app is back, when the screen is sent elsewhere by
// hand, or with the page.

interface Step {
  from: string;
  to: string;
}

/** The most links back that are remembered for a screen; the oldest go first. */
export const MOST_STEPS = 50;

export class SnapshotTrail {
  private readonly steps = new Map<string, Step[]>();
  private readonly owed = new Map<string, string>();
  /** The page each screen's live page was left on. */
  private readonly left = new Map<string, string>();
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** A link took the screen from one page's snapshot to another's. */
  followed(frameId: string, from: string, to: string): void {
    const steps = this.steps.get(frameId) ?? [];
    this.steps.set(frameId, [...steps, { from, to }].slice(-MOST_STEPS));
    this.owed.set(frameId, to);
    if (!this.left.has(frameId)) this.left.set(frameId, from);
    this.changed();
  }

  /** Where the screen's live page still is: the page the first link was followed from, until it's settled. */
  liveAt(frameId: string): string | undefined {
    return this.left.get(frameId);
  }

  /** The page Back goes to, or null: only while the screen is still where the last link took it. */
  backTo(frameId: string, current: string): string | null {
    const last = this.steps.get(frameId)?.at(-1);
    return last && last.to === current ? last.from : null;
  }

  /** Take the last step back: the page to show, or null where there is none. */
  back(frameId: string, current: string): string | null {
    const to = this.backTo(frameId, current);
    if (to === null) return null;
    const left = (this.steps.get(frameId) ?? []).slice(0, -1);
    if (left.length) this.steps.set(frameId, left);
    else this.steps.delete(frameId);
    this.owed.set(frameId, to);
    this.changed();
    return to;
  }

  /** The app is back: there is no way back any more, and this is the page the screen's live page is to go to, once. */
  settle(frameId: string): string | null {
    const to = this.owed.get(frameId) ?? null;
    this.forget(frameId);
    return to;
  }

  /** The screen was sent somewhere by hand, or is gone. */
  forget(frameId: string): void {
    this.left.delete(frameId);
    const had = this.steps.delete(frameId);
    if (this.owed.delete(frameId) || had) this.changed();
  }

  private changed(): void {
    for (const listener of this.listeners) listener();
  }
}

export const snapshotTrail = new SnapshotTrail();
