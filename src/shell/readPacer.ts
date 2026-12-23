// Reading the page's tokens again when screens say their root changed (SPEC.md, "Tokens"): several screens of one
// board toggle their theme together, and a page may toggle its root often, so the reads are paced.

/** The least time between two reads the pacer starts. */
export const READ_GAP_MS = 300;

/** Runs `read` once for any number of pokes within a gap, and never twice within `gap` of each other. */
export class ReadPacer {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly read: () => void,
    private readonly gap = READ_GAP_MS,
    private readonly now: () => number = Date.now,
  ) {}

  poke(): void {
    if (this.timer !== null) return;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        this.lastAt = this.now();
        this.read();
      },
      Math.max(0, this.lastAt + this.gap - this.now()),
    );
  }

  cancel(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
