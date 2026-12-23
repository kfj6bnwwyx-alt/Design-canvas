// A press on a screen's snapshot, on its way: from the page or the board hearing it go down until the pick it made is
// heard, or nothing comes. The frame it was made on isn't replaced meanwhile (snapshotSwap.ts), or the pick is lost.

/** How long a press is waited on when nothing answers it, as a press on empty page or a drag, in ms. */
export const PRESS_WAIT = 1000;

export class PressHold {
  private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly over: (frameId: string) => void) {}

  held(frameId: string): boolean {
    return this.timers.has(frameId);
  }

  start(frameId: string): void {
    clearTimeout(this.timers.get(frameId));
    this.timers.set(
      frameId,
      setTimeout(() => this.done(frameId), PRESS_WAIT),
    );
  }

  done(frameId: string): void {
    if (!this.timers.has(frameId)) return;
    clearTimeout(this.timers.get(frameId));
    this.timers.delete(frameId);
    this.over(frameId);
  }
}
