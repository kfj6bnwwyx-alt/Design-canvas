/**
 * The nested scroll area a wheel over `target` should scroll, if any: the
 * nearest ancestor with `overflow: auto | scroll` that can still move in the
 * wheel's direction. The page's own scroller doesn't count, so in Inspect mode
 * a wheel over the page still pans the canvas; only lists, panels and other
 * scroll boxes inside the page keep their scrolling. At its limit, a box hands
 * the wheel back (no scroll chaining into the canvas mid-gesture is needed:
 * the next event pans).
 */
export function nestedScroller(target: EventTarget | null, dx: number, dy: number): Element | null {
  const root = target instanceof Node ? target.ownerDocument : null;
  const page = root?.scrollingElement ?? root?.documentElement;
  for (let el = target instanceof Element ? target : null; el && el !== page && el !== root?.body; el = parentOf(el)) {
    if (canScroll(el, dx, dy)) return el;
  }
  return null;
}

/** Up through shadow roots too, so scroll boxes inside web components count. */
function parentOf(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

const SCROLLS = /^(auto|scroll|overlay)$/;

function canScroll(el: Element, dx: number, dy: number): boolean {
  const style = getComputedStyle(el);
  // In right-to-left boxes scrollLeft runs from 0 at the right edge to negative, so rightwards is backwards.
  const ddx = style.direction === 'rtl' ? -dx : dx;
  return (
    (dy !== 0 && SCROLLS.test(style.overflowY) && roomToScroll(el.scrollTop, el.scrollHeight, el.clientHeight, dy)) ||
    (dx !== 0 && SCROLLS.test(style.overflowX) && roomToScroll(el.scrollLeft, el.scrollWidth, el.clientWidth, ddx))
  );
}

/**
 * Whether a box scrolled `pos` from its start can move by `delta` towards its
 * end (positive) or start (negative). `pos` may be negative (RTL); only its distance counts.
 */
export function roomToScroll(pos: number, size: number, client: number, delta: number): boolean {
  const max = size - client;
  if (max < 1) return false;
  const at = Math.abs(pos);
  return delta > 0 ? at < max - 0.5 : at > 0.5;
}
