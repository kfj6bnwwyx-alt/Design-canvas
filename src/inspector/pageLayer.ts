// A dialog on a screen. Window units in the page are the device's (windowUnits.ts), so a modal sized `60vh` is as tall
// as on the device, but the screen is only as tall as its page, which may be much less: the modal then centres in a
// window it doesn't fit, with its top out of reach. So the screen is told that a layer is open, and shows the device's
// height until it closes. The page's own height isn't touched (a layer is `fixed` and doesn't count in it), so this
// can't be mistaken for a page that follows its window, and it doesn't depend on the screen's height either: a
// backdrop is as tall as the window by definition, so it is the same whichever height the screen is.
//
// A layer is something showing over the page that takes the pointer: rendered (not `display: none`, hidden, clear, inert
// or `aria-hidden`, nor in something that is), with a real area inside the window, and what the pointer would hit at
// most of a few points on it. That rules out a closed drawer kept in the page, a full-window background behind its
// content, and a layer the pointer goes through. Of what declares itself one, only a modal `<dialog>` (not one opened
// with `show()`), `[aria-modal="true"]` and a popover that covers most of the window count: a tooltip doesn't. And it has
// to stay for a while before the screen grows (`layerShown`), so a loading overlay on a route change moves nothing.

/** What decides whether a box is a backdrop. */
export interface Box {
  position: string;
  visibility: string;
  pointerEvents: string;
  zIndex: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LayerEnv {
  win: { width: number; height: number };
  /** The elements matching a selector; none if the browser doesn't know it. */
  query: (selector: string) => Element[];
  /** What the pointer would hit at a point, topmost first, as seen from the document or the shadow root `scope`. */
  hit: (x: number, y: number, scope: Document | ShadowRoot) => Element[];
}

/** Room for a rounding error, in px. */
const SLACK = 1;
/** How many elements are looked at, so a huge page costs no more than a small one. */
const LOOK_AT = 300;
/** The least a layer shows of itself in the window, each way, in px. */
const MIN_SIDE = 24;
/** How much of the window a popover has to cover to be a layer, each way. */
const MOST = 0.8;
/** How many of the five points tried the layer has to be the topmost at. */
const HITS = 3;
/**
 * How long a layer has to be open before the screen grows, in ms. A loading overlay shown on a route change is up for
 * 100 to 300 ms, and moving the screen for it, and back, is worse than a dialog being cut off for a moment longer.
 */
export const LAYER_DELAY = 400;

/** Whether a box is a backdrop: fixed, in front, taking the pointer, and as big as the window. */
export function coversWindow(box: Box, win: { width: number; height: number }): boolean {
  if (box.position !== 'fixed' || box.visibility === 'hidden' || box.pointerEvents === 'none') return false;
  if (Number.parseInt(box.zIndex, 10) < 0) return false;
  return box.left <= SLACK && box.top <= SLACK && box.width >= win.width - SLACK && box.height >= win.height - SLACK;
}

/** Whether the element and everything around it is shown at all: not removed, hidden, clear or marked as out of reach. */
function rendered(el: Element): boolean {
  for (let n: Element | null = el; n; n = n.parentElement) {
    if (n.hasAttribute('inert') || n.getAttribute('aria-hidden') === 'true' || n.hasAttribute('hidden')) return false;
    const style = getComputedStyle(n);
    if (style.display === 'none' || (n === el && style.visibility === 'hidden')) return false;
    if (Number.parseFloat(style.opacity) === 0) return false;
  }
  return true;
}

/** The part of the element inside the window, if it has a real area. */
function shownPart(el: Element, win: LayerEnv['win']) {
  const r = el.getBoundingClientRect();
  const left = Math.max(r.left, 0);
  const top = Math.max(r.top, 0);
  const width = Math.min(r.left + r.width, win.width) - left;
  const height = Math.min(r.top + r.height, win.height) - top;
  return width >= MIN_SIDE && height >= MIN_SIDE ? { left, top, width, height } : null;
}

const scopeOf = (el: Element): Document | ShadowRoot => {
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root : el.ownerDocument;
};

/** Whether `inner` is `layer` or in it, in the flat tree: through shadow roots, and from a slot's content to its slot. */
export function within(layer: Element, inner: Element): boolean {
  let n: Node | null = inner;
  for (let steps = 0; n && steps < 1000; steps++) {
    if (n === layer) return true;
    // What a component holds in its light tree is shown through its slots, in the layer if the layer is in the component.
    if ((n as Element).shadowRoot?.contains(layer)) return true;
    n = (n as Element).assignedSlot ?? n.parentNode ?? (n as ShadowRoot).host ?? null;
  }
  return false;
}

/** Whether the pointer would hit the element, or what's in it, at most of five points on its shown part. */
function takesPointer(el: Element, part: { left: number; top: number; width: number; height: number }, env: LayerEnv) {
  const inset = Math.min(16, part.width / 4, part.height / 4);
  const { left, top, width, height } = part;
  const points = [
    [left + width / 2, top + height / 2],
    [left + inset, top + inset],
    [left + width - inset, top + inset],
    [left + inset, top + height - inset],
    [left + width - inset, top + height - inset],
  ];
  const hits = points.filter(([x, y]) => {
    const top = env.hit(x, y, scopeOf(el))[0];
    return !!top && within(el, top);
  });
  return hits.length >= HITS;
}

/** Whether the element is shown over the page and takes the pointer: rendered, with a real area in the window. */
export function showing(el: Element, env: LayerEnv): boolean {
  if (!rendered(el)) return false;
  const part = shownPart(el, env.win);
  return !!part && takesPointer(el, part, env);
}

/** Elements that say they're a layer: a modal dialog, something marked modal, and a popover as big as the window. */
function declared(env: LayerEnv): Element[] {
  const covers = (el: Element) => {
    const r = el.getBoundingClientRect();
    return r.width >= env.win.width * MOST && r.height >= env.win.height * MOST;
  };
  return [
    ...env.query('dialog[open]:modal'),
    ...env.query('[aria-modal="true"]'),
    ...env.query(':popover-open').filter(covers),
  ];
}

/** Fixed elements among the page's top ones and what they hold, as big as the window: where a modal's backdrop is put. */
function backdrops(win: LayerEnv['win']): Element[] {
  const top = Array.from(document.body?.children ?? []);
  const candidates = [...top, ...top.flatMap((el) => Array.from(el.children))].slice(0, LOOK_AT);
  return candidates.filter((el) => {
    const style = getComputedStyle(el);
    if (style.position !== 'fixed') return false;
    const { left, top: y, width, height } = el.getBoundingClientRect();
    const { visibility, pointerEvents, zIndex } = style;
    return coversWindow({ position: 'fixed', visibility, pointerEvents, zIndex, left, top: y, width, height }, win);
  });
}

/** Whether something is showing over the page that takes the pointer, which the page lays out against the window. */
export function layerOpen(env: LayerEnv = pageEnv()): boolean {
  return [...declared(env), ...backdrops(env.win)].slice(0, LOOK_AT).some((el) => showing(el, env));
}

/**
 * This page as `layerOpen` looks at it: the document and the open shadow roots it's given (a closed one can't be reached
 * from outside, so a modal in it isn't seen).
 */
export function pageEnv(roots: () => ShadowRoot[] = () => []): LayerEnv {
  return {
    win: { width: window.innerWidth, height: window.innerHeight },
    query: (selector) => {
      try {
        return [document, ...roots()].flatMap((scope) => Array.from(scope.querySelectorAll(selector)));
      } catch {
        return []; // a browser that doesn't know the selector has no such thing open
      }
    },
    hit: (x, y, scope) => scope.elementsFromPoint(x, y),
  };
}

/**
 * Whether a layer that has been seen open since `since` (null: not seen) is to be shown now: only once it has stayed
 * `delay` ms, and not at all the moment it's gone.
 */
export function layerShown(
  since: number | null,
  seen: boolean,
  now: number,
  delay: number,
): { since: number | null; shown: boolean } {
  if (!seen) return { since: null, shown: false };
  const from = since ?? now;
  return { since: from, shown: now - from >= delay };
}
