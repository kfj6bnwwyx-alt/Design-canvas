// The page's root changing its class or attributes by itself (SPEC.md, "Tokens"): a script that toggles `.dark` or
// `data-theme` changes which theme's tokens are in force. Looked at only while something wants to know, and told at most
// once a `gap`, so a page that sets its root's attributes over and over costs one call a `gap` and an idle one nothing.

/** Attributes whose change says nothing of a theme: the root's inline style, and the canvas's own marks. */
const passing = (name: string | null): boolean => !name || name === 'style' || name.startsWith('data-canvas');

/** The least time between two calls of `changed`. */
export const ROOT_GAP_MS = 250;

export class RootWatch {
  private observer: MutationObserver | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly doc: Document,
    /** Whether anything wants to know now. */
    private readonly wanted: () => boolean,
    private readonly changed: () => void,
    private readonly gap = ROOT_GAP_MS,
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Look at the root while it is wanted, and stop as soon as it isn't: call it whenever `wanted` may have changed. */
  update(): void {
    if (!this.wanted()) {
      this.stop();
      return;
    }
    if (this.observer) return;
    const Observer = this.doc.defaultView?.MutationObserver;
    if (!Observer) return;
    this.observer = new Observer((records) => this.heard(records));
    this.observer.observe(this.doc.documentElement, { attributes: true });
  }

  /** Whether the root is being looked at now. */
  get watching(): boolean {
    return this.observer !== null;
  }

  private stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private heard(records: MutationRecord[]): void {
    if (this.timer !== null || records.every((r) => passing(r.attributeName))) return;
    const wait = Math.max(0, this.lastAt + this.gap - this.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.lastAt = this.now();
      if (this.wanted()) this.changed();
    }, wait);
  }
}
