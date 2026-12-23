// Whether an element is in something a click opens and a page's reload or a component drawn again closes: a dialog, a
// menu, a popover or a fixed box. Verification waits for one of those to be opened again rather than fail (verdict.ts).

const LAYERS =
  'dialog, [role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [popover], [aria-modal="true"]';

/** The element around this one, out of a shadow root if it's at its top. */
function parentOf(el: Element): Element | null {
  const root = el.getRootNode();
  return el.parentElement ?? (root instanceof ShadowRoot ? root.host : null);
}

export function inLayer(el: Element): boolean {
  for (let at: Element | null = el; at; at = parentOf(at)) {
    if (at.matches(LAYERS) || getComputedStyle(at).position === 'fixed') return true;
  }
  return false;
}
