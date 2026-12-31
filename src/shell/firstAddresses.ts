// Where a screen Claude has just added ends up. A page can send its own screen elsewhere as it loads (a redirect, in a
// single-page app a `<Navigate>` a moment after mounting), and the add's answer is worth waiting for until it has: the
// screen is then at an address Claude didn't ask for, which another screen may already show. Every address a screen's
// page reports comes here (`pageAddress` in inspectorMessages.ts); only a screen being waited for is kept track of.

/** How long after the last address a page reports it's taken to have stopped moving. */
export const SETTLE_MS = 500;
/** The longest an add's answer waits for a page to load and settle; a page that says nothing in that time is left as it is. */
export const CAP_MS = 3000;

interface Watch {
  settle?: ReturnType<typeof setTimeout>;
  cap: ReturnType<typeof setTimeout>;
  done: () => void;
}

export class FirstAddresses {
  private readonly watches = new Map<string, Watch>();

  constructor(
    private readonly settleMs = SETTLE_MS,
    private readonly capMs = CAP_MS,
  ) {}

  /** Resolves once the screen's page has reported an address and gone `settleMs` without another, or at the cap. */
  settled(frameId: string): Promise<void> {
    this.watches.get(frameId)?.done();
    return new Promise((resolve) => {
      const done = () => {
        const watch = this.watches.get(frameId);
        if (watch?.done !== done) return;
        clearTimeout(watch.settle);
        clearTimeout(watch.cap);
        this.watches.delete(frameId);
        resolve();
      };
      this.watches.set(frameId, { cap: setTimeout(done, this.capMs), done });
    });
  }

  /** The screen's page says it is at an address (a load, or a move of its own). */
  reported(frameId: string): void {
    const watch = this.watches.get(frameId);
    if (!watch) return;
    clearTimeout(watch.settle);
    watch.settle = setTimeout(watch.done, this.settleMs);
  }

  /** The screen left the board: its page will say nothing more, so nothing waits for it. */
  forget(frameId: string): void {
    this.watches.get(frameId)?.done();
  }
}

export const firstAddresses = new FirstAddresses();
