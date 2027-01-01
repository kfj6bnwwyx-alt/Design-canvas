// The selection measured again once the page's styles have changed: a hot update can land after everything else that
// would measure it (verification takes the preview away first), and a field would go on showing the old value.
// Reporting changes nothing `StyleChanges` counts, so it can't call itself: previews are inline or in sheets of the
// canvas's own.

/** How long the changes of one update are gathered up before the selection is measured. */
const BURST_MS = 100;
/** The least time between two reports, for a page that goes on rewriting its styles. */
const GAP_MS = 500;

export class RestyledReport {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly selected: () => Element | null,
    private readonly report: () => void,
  ) {}

  /** A linked stylesheet's rules arrive when it has loaded, which is after the change that added it. */
  follow(doc: Document): void {
    const loaded = (e: Event) => {
      const target = e.target;
      if (target instanceof Element && target.matches('link[rel~="stylesheet" i]')) this.soon();
    };
    doc.addEventListener('load', loaded, true);
  }

  /** The styles changed. A report already waiting covers this change too, so a busy page never puts one off. */
  soon(): void {
    if (this.timer !== null || !this.selected()) return;
    this.timer = setTimeout(
      () => {
        this.timer = null;
        // An element the update took out is the previews' to say, not measured as nothing.
        if (!this.selected()?.isConnected) return;
        this.lastAt = performance.now();
        this.report();
      },
      Math.max(BURST_MS, this.lastAt + GAP_MS - performance.now()),
    );
  }
}
