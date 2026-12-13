import { nextFrame } from './frames.ts';
import { LAYER_DELAY, layerOpen, layerShown, pageEnv } from './pageLayer.ts';
import { ShadowWatch } from './shadowWatch.ts';

/**
 * How tall the page's content is. Not the document's scrollHeight: that's never less than the frame, so a frame
 * could grow to fit but never shrink. Overlays are `fixed`, and don't count.
 */
function contentHeight(): number {
  const body = document.body;
  if (!body) return 0;
  let bottom = 0;
  for (const el of Array.from(body.children)) {
    if (getComputedStyle(el).position === 'fixed') continue;
    bottom = Math.max(bottom, el.getBoundingClientRect().bottom);
  }
  const { marginBottom, paddingBottom } = getComputedStyle(body);
  return Math.ceil(
    bottom + window.scrollY + (Number.parseFloat(marginBottom) || 0) + (Number.parseFloat(paddingBottom) || 0),
  );
}

/** The most often a change to the page is looked at for a layer, in ms. The first look after a quiet time is at once. */
const LOOK_EVERY = 250;

/** The same while a layer is open, so that it going is seen soon, in ms. */
const LOOK_WHILE_SHOWN = 50;

/** Time for a burst of layout changes, or the frame's own resize, to settle. */
const SETTLE = 150;

/**
 * The longest a burst of changes holds a measurement back, in ms. A page whose layout changes more often than `SETTLE`
 * forever would otherwise never be measured.
 */
const MAX_SETTLE = 1000;

/**
 * When, after the page loads, the height is looked at again whether or not the browser said anything. A
 * cross-origin frame that's out of view gets few or no ResizeObserver callbacks (none or one, where in view there are
 * two), while its page goes on loading and growing; its timers run at their usual rate, and a forced layout still
 * gives the height. The last is
 * far enough out for a page that loads its content slowly, and the schedule is short so a quiet page costs nothing.
 */
export const LATE_LOOKS = [1000, 3000, 7000, 15000, 30000, 60000];

/**
 * What on the page can open a layer: a change to the page's elements, or to the few attributes that show or hide one.
 * Not the page's every style, which an animation changes all the time.
 */
const LAYER_ATTRIBUTES = ['open', 'hidden', 'class', 'style', 'aria-modal', 'aria-hidden'];

/**
 * What says a layer may have opened or closed without a change to the page's attributes: a transition or animation
 * that ended (a drawer slid in), a popover opened or closed by its own button (`toggle`, which a dialog fires too), and a
 * dialog closed or cancelled. None bubbles, so they're heard in the capture phase, on the document and in each open root.
 */
const LAYER_EVENTS = ['transitionend', 'animationend', 'toggle', 'close', 'cancel'];

const LAYER_INIT: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: LAYER_ATTRIBUTES,
};

type Report = (height: number, viewport: number, layer: boolean, rendered: boolean) => void;

/** The state of one `watchContentHeight`: what was last said, and the timers for what is still to be looked at. */
class HeightWatch {
  private last = '';
  // Since when a layer has been seen open without a break (pageLayer.ts), by `now`, and the timer for its moment.
  private since: number | null = null;
  private mark: ReturnType<typeof setTimeout> | undefined;
  private looked = Number.NEGATIVE_INFINITY;
  private settle: ReturnType<typeof setTimeout> | undefined;
  private waiting = false;
  private shown = false;
  // When the last change came that a look was held back for: a layer found open by a look that was late can't have been opened before it.
  private triggered: number | null = null;
  // A look for a layer says nothing new of the height: that is measured once the page has settled (`measure`), not
  // in the middle of a change, which can be a height the page never rests at.
  // It goes with the window height it was measured at: said with a newer window, a height the page hasn't answered to yet
  // would look like content that didn't follow its window.
  private reported: { height: number; viewport: number } | null = null;
  // Whether the page has drawn a frame since its window last changed: one that hasn't (out of view, where Chrome holds
  // animation frames back) hasn't run what it does on a resize in a frame, so the height says nothing of it yet.
  private rendered = true;
  private heldSince: number | null = null;
  private heldAlways = false;
  private readonly mutations: MutationObserver;
  // A modal in a component's open shadow root is as much the page's: its changes and events are followed there too.
  private readonly shadows: ShadowWatch;

  constructor(
    private readonly report: Report,
    private readonly layerSeen: (() => boolean) | undefined,
    private readonly now: () => number,
  ) {
    this.mutations = new MutationObserver((records) => {
      this.shadows.added(records);
      this.lookSoon();
    });
    this.shadows = new ShadowWatch(this.mutations, LAYER_INIT, (target) => this.listenForLayers(target));
  }

  /** Begin watching the page; the way to ask for a report regardless. */
  start(): () => void {
    for (const at of LATE_LOOKS) setTimeout(this.changed, at);
    const observer = new ResizeObserver(this.changed);
    observer.observe(document.documentElement);
    if (document.body) observer.observe(document.body);
    window.addEventListener('resize', () => this.windowResized());
    this.mutations.observe(document.documentElement, LAYER_INIT);
    this.listenForLayers(document);
    this.shadows.start(document);
    return () => this.measure(true);
  }

  private readonly changed = () => this.measure(false);

  private windowResized(): void {
    this.rendered = false;
    nextFrame(() => {
      this.rendered = true;
      this.changed();
    });
    this.changed();
  }

  private listenForLayers(target: Document | ShadowRoot): void {
    for (const type of LAYER_EVENTS) target.addEventListener(type, this.lookSoon, true);
  }

  private open(): boolean {
    return this.layerSeen ? this.layerSeen() : layerOpen(pageEnv(() => this.shadows.open()));
  }

  /** The height and window to say: the last ones for a look at a layer alone, else a fresh measure. */
  private measured(layerOnly: boolean): { height: number; viewport: number } {
    return (layerOnly && this.reported) || { height: contentHeight(), viewport: window.innerHeight };
  }

  /** Whether a layer is open and shown now; the timer for the moment it will have stayed long enough is set. */
  private layerNow(): boolean {
    const seen = this.open();
    const state = layerShown(this.since ?? (seen ? this.triggered : null), seen, this.now(), LAYER_DELAY);
    this.triggered = null;
    this.since = state.since;
    this.shown = state.shown;
    clearTimeout(this.mark);
    const since = this.since;
    if (seen && !state.shown && since !== null)
      this.mark = setTimeout(() => this.look(false, true), Math.max(0, LAYER_DELAY - (this.now() - since)));
    return state.shown;
  }

  private look(always: boolean, layerOnly = false): void {
    this.looked = this.now();
    const { height, viewport } = this.measured(layerOnly);
    const shown = this.layerNow();
    // Before the first height has settled there is nothing to say about a layer that is not showing.
    if (layerOnly && this.reported === null && !shown) return;
    const key = `${height} ${viewport} ${shown} ${this.rendered}`;
    if (!always && key === this.last) return;
    this.last = key;
    this.reported = { height, viewport };
    this.report(height, viewport, shown, this.rendered);
  }

  /**
   * The height or window changed: looked at when it settles, or at the latest `MAX_SETTLE` after the first change held
   * back (by the clock, so a restart doesn't push it on), since a page that never settles is measured about that often.
   */
  private measure(always: boolean): void {
    clearTimeout(this.settle);
    this.heldSince ??= this.now();
    this.heldAlways ||= always;
    const wait = Math.min(SETTLE, Math.max(0, this.heldSince + MAX_SETTLE - this.now()));
    this.settle = setTimeout(() => {
      const every = this.heldAlways;
      this.heldSince = null;
      this.heldAlways = false;
      this.look(every);
    }, wait);
  }

  /** Something that may open or close a layer: looked at at once, and then not again for `LOOK_EVERY`. */
  private readonly lookSoon = (): void => {
    // While a layer is shown a look is cheap to ask for, so that its going is seen soon.
    const wait = this.looked + (this.shown ? LOOK_WHILE_SHOWN : LOOK_EVERY) - this.now();
    if (wait <= 0) {
      this.look(false, true);
      return;
    }
    this.triggered = this.now();
    if (this.waiting) return;
    this.waiting = true;
    setTimeout(() => {
      this.waiting = false;
      this.look(false, true);
    }, wait);
  };
}

/**
 * Report the content's height when it or the window changes, and whether a layer is open over it (pageLayer.ts: a
 * modal opening doesn't resize anything). Returns a way to ask for a report regardless.
 *
 * A layer is looked for the moment something that can open one happens, not after a wait, and shown once it has been
 * open `LAYER_DELAY` by the clock. That takes one timer (for the moment it will have stayed long enough), and any look
 * after that moment says so too, so a screen whose timers Chrome runs once a second still grows within about a second.
 * Rather than chained waits, each of which would take that long.
 */
export function watchContentHeight(
  report: Report,
  layerSeen?: () => boolean,
  now: () => number = () => performance.now(),
): () => void {
  return new HeightWatch(report, layerSeen, now).start();
}
