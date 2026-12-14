// A button left saying `aria-expanded="true"` after its menu has closed is not a layer open. Its popup is looked for
// through `aria-controls` and counted only when it is really showing; where that can't be told, the button counts, as
// it always did, so Esc stays the page's.

type Root = Document | ShadowRoot;

/** The root and the open shadow roots under it. */
function rootsFrom(root: Root): Root[] {
  const roots: Root[] = [root];
  for (const el of Array.from(root.querySelectorAll('*'))) {
    if (el.shadowRoot) roots.push(...rootsFrom(el.shadowRoot));
  }
  return roots;
}

/** The element with this id: in the button's own root first, then in the open shadow roots under it. */
function findById(button: Element, id: string): Element | null {
  const root = button.getRootNode() as Root;
  if (typeof root.getElementById !== 'function') return null;
  for (const r of rootsFrom(root)) {
    const found = r.getElementById(id);
    if (found) return found;
  }
  return null;
}

/** The parent in the flat tree: out of an open shadow root to its host. */
function parentOf(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode() as ShadowRoot;
  return root.host ?? null;
}

/** Whether it, or something it sits in, is taken out by `hidden`, `display: none` or `visibility: hidden`. */
function hiddenByStyle(el: Element): boolean {
  const view = el.ownerDocument.defaultView;
  if (!view) return false;
  for (let at: Element | null = el; at; at = parentOf(at)) {
    if (at.hasAttribute('hidden') && at.getAttribute('hidden') !== 'until-found') return true;
    if (view.getComputedStyle(at).display === 'none') return true;
  }
  return view.getComputedStyle(el).visibility === 'hidden';
}

/** Whether the page has layout at all, so that a box of no size means something (a document with none gives every box 0). */
function hasLayout(doc: Document): boolean {
  return doc.documentElement.getBoundingClientRect().height > 0;
}

/** Whether it has no size at all while the page has layout; `display: contents` is no box, so its children decide. */
function collapsed(el: Element): boolean {
  if (!hasLayout(el.ownerDocument)) return false;
  if (el.ownerDocument.defaultView?.getComputedStyle(el).display === 'contents') return false;
  const box = el.getBoundingClientRect();
  return box.width === 0 && box.height === 0 && el.scrollHeight === 0 && el.scrollWidth === 0;
}

function showing(el: Element): boolean {
  return !hiddenByStyle(el) && !collapsed(el);
}

/**
 * Whether the button's popup is open as far as can be told. No `aria-controls` is no telling. Ids that name nothing in
 * its tree are a popup gone; otherwise any one showing will do.
 */
export function popupOpen(button: Element): boolean {
  const ids = (button.getAttribute('aria-controls') ?? '').split(/\s+/).filter(Boolean);
  if (ids.length === 0) return true;
  return ids.some((id) => {
    const popup = findById(button, id);
    return popup !== null && showing(popup);
  });
}
