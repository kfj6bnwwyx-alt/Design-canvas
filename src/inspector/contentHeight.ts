import { nextFrame } from './frames.ts';
import { LAYER_DELAY, layerOpen, layerShown, pageEnv } from './pageLayer.ts';
import { ShadowWatch } from './shadowWatch.ts';

/**
 * How tall the page's content is. Not the document's scrollHeight: that's never less than the frame, so a frame
 * could grow to fit but never shrink. Overlays are `fixed`, and don't count.
 */
export function contentHeight(): number {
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
  report: (height: number, viewport: number, layer: boolean, rendered: boolean) => void,
  layerSeen?: () => boolean,
  now: () => number = () => performance.now(),
): () => void {
  let last = '';
  // Since when a layer has been seen open without a break (pageLayer.ts), by `now`, and the timer for its moment.
  let since: number | null = null;
  let mark: ReturnType<typeof setTimeout> | undefined;
  let looked = Number.NEGATIVE_INFINITY;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let waiting = false;
  let shown = false;
  // When the last change came that a look was held back for: a layer found open by a look that was late can't have been opened before it.
  let triggered: number | null = null;

  const open = (): boolean => (layerSeen ? layerSeen() : layerOpen(pageEnv(() => shadows.open())));

  // A look for a layer says nothing new of the height: that is measured once the page has settled (`measure`), not
  // in the middle of a change, which can be a height the page never rests at.
  // It goes with the window height it was measured at: said with a newer window, a height the page hasn't answered to yet
  // would look like content that didn't follow its window.
  let reported: { height: number; viewport: number } | null = null;
  // Whether the page has drawn a frame since its window last changed: one that hasn't (out of view, where Chrome holds
  // animation frames back) hasn't run what it does on a resize in a frame, so the height says nothing of it yet.
  let rendered = true;
  const look = (always: boolean, layerOnly = false) => {
    looked = now();
    const { height, viewport } = (layerOnly && reported) || { height: contentHeight(), viewport: window.innerHeight };
    const seen = open();
    const state = layerShown(since ?? (seen ? triggered : null), seen, now(), LAYER_DELAY);
    triggered = null;
    since = state.since;
    shown = state.shown;
    clearTimeout(mark);
    if (seen && !state.shown && since !== null)
      mark = setTimeout(() => look(false, true), Math.max(0, LAYER_DELAY - (now() - since)));
    // Before the first height has settled there is nothing to say about a layer that is not showing.
    if (layerOnly && reported === null && !state.shown) return;
    const key = `${height} ${viewport} ${state.shown} ${rendered}`;
    if (!always && key === last) return;
    last = key;
    reported = { height, viewport };
    report(height, viewport, state.shown, rendered);
  };

  /**
   * The height or window changed: looked at when it settles, or at the latest `MAX_SETTLE` after the first change held
   * back (by the clock, so a restart doesn't push it on), since a page that never settles is measured about that often.
   */
  let heldSince: number | null = null;
  let heldAlways = false;
  const measure = (always: boolean) => {
    clearTimeout(settle);
    heldSince ??= now();
    heldAlways ||= always;
    const wait = Math.min(SETTLE, Math.max(0, heldSince + MAX_SETTLE - now()));
    settle = setTimeout(() => {
      const every = heldAlways;
      heldSince = null;
      heldAlways = false;
      look(every);
    }, wait);
  };
  const changed = () => measure(false);

  /** Something that may open or close a layer: looked at at once, and then not again for `LOOK_EVERY`. */
  const lookSoon = () => {
    // While a layer is shown a look is cheap to ask for, so that its going is seen soon.
    const wait = looked + (shown ? LOOK_WHILE_SHOWN : LOOK_EVERY) - now();
    if (wait <= 0) return look(false, true);
    triggered = now();
    if (waiting) return;
    waiting = true;
    setTimeout(() => {
      waiting = false;
      look(false, true);
    }, wait);
  };

  const events = (target: Document | ShadowRoot) => {
    for (const type of LAYER_EVENTS) target.addEventListener(type, lookSoon, true);
  };
  const mutations = new MutationObserver((records) => {
    shadows.added(records);
    lookSoon();
  });
  const init: MutationObserverInit = {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: LAYER_ATTRIBUTES,
  };
  // A modal in a component's open shadow root is as much the page's: its changes and events are followed there too.
  const shadows = new ShadowWatch(mutations, init, events);

  for (const at of LATE_LOOKS) setTimeout(changed, at);
  const observer = new ResizeObserver(changed);
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
  window.addEventListener('resize', () => {
    rendered = false;
    nextFrame(() => {
      rendered = true;
      changed();
    });
    changed();
  });
  mutations.observe(document.documentElement, init);
  events(document);
  shadows.start(document);
  return () => measure(true);
}
