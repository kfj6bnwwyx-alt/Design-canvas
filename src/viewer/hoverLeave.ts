// Noticing the pointer leave a screen's page. A page inside a frame may never hear the pointer go, and its inspector
// then keeps its last hover box drawn. The board hears nothing while the pointer is over a frame, but it hears the
// inspector say the pointer came onto its page, and it hears the pointer again once it's back on the board. Then it
// tells that screen its mode once more, which clears the hover there.
//
// An inspector says the pointer came onto its page only the first time, until it hears it leave, so a screen stays
// in question until its inspector says the pointer left. The board tells it its mode again whenever the pointer comes
// back after the board heard nothing of it for a moment, as it doesn't while the pointer is over a page.

/** Longer than the board goes between pointer events while the pointer moves over it. */
export const AWAY_MS = 100;

/** Which screens may have a hover box left in them, and when to tell them their mode again. */
export class HoverWatch {
  /** Screens whose inspector last said the pointer is over its page: it hasn't heard it leave. */
  private readonly onPage = new Set<string>();
  /** Of those, the ones not told their mode since they said so. */
  private readonly untold = new Set<string>();
  private lastSeen = Number.NEGATIVE_INFINITY;

  /** A screen's inspector said whether the pointer is over its page. */
  heard(screen: string, onPage: boolean): void {
    if (onPage) {
      this.onPage.add(screen);
      this.untold.add(screen);
    } else {
      this.onPage.delete(screen);
      this.untold.delete(screen);
    }
  }

  /** The board saw the pointer at `now` (ms): the screens to tell their mode again, none while it stays on the board. */
  seen(now: number): string[] {
    const back = now - this.lastSeen >= AWAY_MS;
    this.lastSeen = now;
    const tell = back ? [...this.onPage] : [...this.untold];
    this.untold.clear();
    return tell;
  }
}
