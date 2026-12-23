// When to measure what the inspector draws over a page (boxes, comment pins, the working mark): when the page
// scrolls, resizes or changes, rather than on every frame for as long as anything is shown. Each of those wakes the
// redraw loop for a frame; if what it draws moved, it's poked and keeps measuring every frame for a while, so a layout
// that animates is followed frame by frame. A transition or animation starting pokes it straight away, as its first
// frames may not have moved anything yet. What makes no event, as an animation started from script with
// `element.animate`, is caught by a check now and then. A page that changes every frame without moving anything shown
// costs a frame's measuring per change, not a loop that never stops.

/** How long the loop keeps measuring after the page last stirred. */
export const QUIET_MS = 600;
/** How often to check, with no event, whether anything moved. */
export const CHECK_EVERY_MS = 250;

/** Events that mean things on the page may have moved. Scroll doesn't bubble, so all are heard as they go down. */
const CHANGES = ['scroll', 'resize', 'load'] as const;
/** Events that mean something is about to move for a while. */
const MOTIONS = ['transitionrun', 'transitionstart', 'animationstart'] as const;

/** One of the inspector's own elements, whose changes are no change to the page. */
const ours = (node: Node) =>
  node.nodeType === Node.ELEMENT_NODE && (node as Element).localName.startsWith('canvas-inspector');

/** Whether any of `records` changed the page itself, not only the inspector's own elements. */
export function pageChanged(records: MutationRecord[]): boolean {
  return records.some(
    (r) => !ours(r.target) && !(r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every((n) => ours(n))),
  );
}

export class PageStir {
  private last = Number.NEGATIVE_INFINITY;
  private stop: (() => void) | null = null;

  constructor(
    /** Restart the redraw loop. */
    private readonly wake: () => void,
    /** Measure now, saying whether anything moved. */
    private readonly check: () => boolean,
    /** The page itself changed (not the inspector's own elements): what looks for something missing may look again. */
    private readonly changed: () => void = () => {},
  ) {}

  /** Whether the loop should still measure every frame. */
  get moving(): boolean {
    return performance.now() - this.last < QUIET_MS;
  }

  /** Listen while there is something to follow, and not otherwise. */
  watch(on: boolean): void {
    if (on && !this.stop) this.stop = this.listen();
    else if (!on && this.stop) {
      this.stop();
      this.stop = null;
    }
  }

  /** Something moved, or is moving: measure every frame for a while. */
  readonly poke = (): void => {
    this.last = performance.now();
    this.wake();
  };

  /** Something may have moved: measure on the next frame. */
  private readonly nudge = (): void => this.wake();

  private listen(): () => void {
    const options = { capture: true, passive: true };
    for (const type of CHANGES) window.addEventListener(type, this.nudge, options);
    for (const type of MOTIONS) window.addEventListener(type, this.poke, options);
    const mutations = new MutationObserver((records) => {
      if (!pageChanged(records)) return;
      this.changed();
      this.nudge();
    });
    mutations.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    const sizes = new ResizeObserver(this.nudge);
    sizes.observe(document.documentElement);
    const timer = setInterval(() => {
      if (this.check()) this.poke();
    }, CHECK_EVERY_MS);
    return () => {
      for (const type of CHANGES) window.removeEventListener(type, this.nudge, options);
      for (const type of MOTIONS) window.removeEventListener(type, this.poke, options);
      mutations.disconnect();
      sizes.disconnect();
      clearInterval(timer);
    };
  }
}
