/**
 * The nested scroll area a wheel over `target` should scroll, if any: the
 * nearest ancestor with `overflow: auto | scroll` that can still move in the
 * wheel's direction. The page's own scroller doesn't count (`pageCanScroll`
 * asks about that). Used only in a focused screen (wheel.ts).
 */
export function nestedScroller(target: EventTarget | null, dx: number, dy: number): Element | null {
  const root = target instanceof Node ? target.ownerDocument : null;
  const page = root?.scrollingElement ?? root?.documentElement;
  for (let el = target instanceof Element ? target : null; el && el !== page && el !== root?.body; el = parentOf(el)) {
    if (canScroll(el, dx, dy)) return el;
  }
  return null;
}

/**
 * The scroll box a wheel over `target` should scroll, looking no further up than `container` (which counts). For
 * something drawn by the board itself, such as a card: its own scroll boxes, not the board's.
 */
export function scrollerWithin(target: EventTarget | null, container: Element, dx: number, dy: number): Element | null {
  for (let el = target instanceof Element ? target : null; el; el = el === container ? null : parentOf(el)) {
    if (canScroll(el, dx, dy)) return el;
  }
  return null;
}

/** happy-dom leaves an unset overflow empty. */
const VISIBLE = /^(visible)?$/;

/**
 * Whether the page itself can scroll the wheel's way. The window scrolls by the root's overflow, or the body's when
 * the root leaves its own visible; a body is a scroll box of its own only when the root's isn't visible (an app shell's
 * `html { overflow: hidden } body { overflow: auto }`).
 */
export function pageCanScroll(doc: Document, dx: number, dy: number): boolean {
  const root = doc.documentElement;
  const body = doc.body;
  const rootStyle = getComputedStyle(root);
  const rootSets = !VISIBLE.test(rootStyle.overflowX) || !VISIBLE.test(rootStyle.overflowY);
  if (rootSets && body && canScroll(body, dx, dy)) return true;
  const windowStyle = rootSets || !body ? rootStyle : getComputedStyle(body);
  const page = doc.scrollingElement ?? root;
  const scrolls = (overflow: string) => VISIBLE.test(overflow) || SCROLLS.test(overflow);
  return (
    (dy !== 0 &&
      scrolls(windowStyle.overflowY) &&
      roomToScroll(page.scrollTop, page.scrollHeight, page.clientHeight, dy)) ||
    (dx !== 0 &&
      scrolls(windowStyle.overflowX) &&
      roomToScroll(page.scrollLeft, page.scrollWidth, page.clientWidth, dx))
  );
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
