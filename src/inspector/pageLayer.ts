// A dialog on a screen. Window units in the page are the device's (windowUnits.ts), so a modal sized `60vh` is as tall
// as on the device, but the screen is only as tall as its page, which may be much less: the modal then centres in a
// window it doesn't fit, with its top out of reach. So the screen is told that a layer is open, and shows the device's
// height until it closes. The page's own height isn't touched (a layer is `fixed` and doesn't count in it), so this
// can't be mistaken for a page that follows its window, and it doesn't depend on the screen's height either: a
// backdrop is as tall as the window by definition, so it is the same whichever height the screen is.

/** What decides whether a box is a layer over the page. */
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

/** Room for a rounding error, in px. */
const SLACK = 1;
/** How many elements are looked at, so a huge page costs no more than a small one. */
const LOOK_AT = 300;

/** Whether a box is a backdrop: fixed, in front, taking the pointer, and as big as the window. */
export function coversWindow(box: Box, win: { width: number; height: number }): boolean {
  if (box.position !== 'fixed' || box.visibility === 'hidden' || box.pointerEvents === 'none') return false;
  if (Number.parseInt(box.zIndex, 10) < 0) return false;
  return box.left <= SLACK && box.top <= SLACK && box.width >= win.width - SLACK && box.height >= win.height - SLACK;
}

const isShown = (el: Element) => {
  const { width, height } = el.getBoundingClientRect();
  return width > 0 && height > 0 && getComputedStyle(el).visibility !== 'hidden';
};

/** An open dialog, something marked modal, or an open popover, that is showing. */
function declaredLayer(): boolean {
  for (const selector of ['dialog[open]', '[aria-modal="true"]', ':popover-open']) {
    try {
      if (Array.from(document.querySelectorAll(selector)).some(isShown)) return true;
    } catch {
      // A browser that doesn't know the selector has no such thing open.
    }
  }
  return false;
}

/** A backdrop among the page's top elements and what they hold: where a modal is put, however it's made. */
function backdropOpen(): boolean {
  const win = { width: window.innerWidth, height: window.innerHeight };
  const top = Array.from(document.body?.children ?? []);
  const candidates = [...top, ...top.flatMap((el) => Array.from(el.children))].slice(0, LOOK_AT);
  return candidates.some((el) => {
    const style = getComputedStyle(el);
    if (style.position !== 'fixed') return false;
    const { left, top: y, width, height } = el.getBoundingClientRect();
    const { visibility, pointerEvents, zIndex } = style;
    return coversWindow({ position: 'fixed', visibility, pointerEvents, zIndex, left, top: y, width, height }, win);
  });
}

/** Whether the page has a layer open that is laid out against the window. */
export const layerOpen = (): boolean => declaredLayer() || backdropOpen();
