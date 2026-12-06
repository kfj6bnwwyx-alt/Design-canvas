import { LAYER_DELAY, layerOpen, layerShown } from './pageLayer.ts';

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

/** The most often changes to the page are looked at for a layer, in ms. */
const LOOK_EVERY = 250;

/** Time for a burst of layout changes, or the frame's own resize, to settle. */
const SETTLE = 150;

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
 * Report the content's height when it or the window changes, and whether a layer is open over it (pageLayer.ts: a
 * modal opening doesn't resize anything). Returns a way to ask for a report regardless.
 */
export function watchContentHeight(
  report: (height: number, viewport: number, layer: boolean) => void,
  layerSeen: () => boolean = layerOpen,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = '';
  // Since when a layer has been seen open without a break (pageLayer.ts).
  let since: number | null = null;
  const measure = (always: boolean) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const height = contentHeight();
      const viewport = window.innerHeight;
      const seen = layerSeen();
      const now0 = Date.now();
      const state = layerShown(since, seen, now0, LAYER_DELAY);
      since = state.since;
      const layer = state.shown;
      // Looked at again when it has stayed long enough, whether or not anything has changed by then.
      if (seen && !layer && since !== null) setTimeout(changed, Math.max(0, LAYER_DELAY - (now0 - since)));
      const now = `${height} ${viewport} ${layer}`;
      if (!always && now === last) return;
      last = now;
      report(height, viewport, layer);
    }, SETTLE);
  };
  const changed = () => measure(false);
  for (const at of LATE_LOOKS) setTimeout(changed, at);
  const observer = new ResizeObserver(changed);
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
  window.addEventListener('resize', changed);
  // Not restarted by each change, or a page that changes all the time would keep this waiting forever.
  let looking = false;
  const lookSoon = () => {
    if (looking) return;
    looking = true;
    setTimeout(() => {
      looking = false;
      changed();
    }, LOOK_EVERY);
  };
  new MutationObserver(lookSoon).observe(document.documentElement, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: LAYER_ATTRIBUTES,
  });
  // A drawer slides in, or a dialog fades in, after the change that opened it, and shows once that's done.
  for (const end of ['transitionend', 'animationend']) document.addEventListener(end, lookSoon, true);
  return () => measure(true);
}
