// A screen Claude has added whose page moves itself after the add was answered, as a login check that comes back a few
// seconds later does (addEnds.ts says what's told). A screen is watched for a while, and only for moves that are the
// page's own: it's let go once someone uses it, or once it's sent somewhere else.

/** How long after an add a page's move is still taken for a redirect, in ms. */
export const LATE_MS = 30_000;

interface Watch {
  at: string;
  until: number;
  onMove: () => void;
}

export class LateMoves {
  private readonly watches = new Map<string, Watch>();

  constructor(private readonly lateMs = LATE_MS) {}

  /** The screen is at `at`; call `onMove` each time its page goes somewhere else by itself. */
  watch(frameId: string, at: string, onMove: () => void, now = Date.now()): void {
    this.watches.set(frameId, { at, onMove, until: now + this.lateMs });
  }

  /** The screen's page reports `to`, and the board had it at `from`. */
  moved(frameId: string, from: string | undefined, to: string, now = Date.now()): void {
    const watch = this.watches.get(frameId);
    if (!watch) return;
    // Not where it was left: someone, or something, sent it elsewhere.
    if (now > watch.until || from !== watch.at) {
      this.forget(frameId);
      return;
    }
    if (to === from) return;
    watch.at = to;
    watch.onMove();
  }

  /** Someone pressed or typed in the screen, so where it goes is theirs, or it has been told. */
  forget(frameId: string): void {
    this.watches.delete(frameId);
  }
}

export const lateMoves = new LateMoves();
