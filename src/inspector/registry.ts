import { type AnchorRef, resolveAnchor } from './anchors.ts';

/**
 * Ids for elements, kept only here and never written to the DOM. The session
 * prefix keeps ids unique across page loads.
 *
 * Besides its own elements, the registry finds "mirrors": this page's copy of
 * an element another screen (or an earlier load of this page) knows by id,
 * located by selector and remembered so later changes and resets reach it.
 */
export class ElementRegistry {
  private readonly session = Math.random().toString(36).slice(2, 7);
  private nextId = 1;
  private readonly ids = new WeakMap<Element, string>();
  private readonly byId = new Map<string, WeakRef<Element>>();
  private readonly mirrors = new Map<string, WeakRef<Element>>();

  idOf(el: Element): string {
    let id = this.ids.get(el);
    if (!id) {
      id = `${this.session}-${this.nextId++}`;
      this.ids.set(el, id);
      this.byId.set(id, new WeakRef(el));
    }
    return id;
  }

  /** One of this page's own elements. */
  own(id: string): Element | null {
    return this.byId.get(id)?.deref() ?? null;
  }

  /** An own element, or else a mirror: remembered, or found now by its anchor. */
  find(id: string, anchor?: AnchorRef): Element | null {
    const own = this.own(id);
    if (own?.isConnected) return own;
    const known = this.mirrors.get(id)?.deref();
    if (known?.isConnected) return known;
    // One of its own that has left the page is still the answer, unless the page has moved to another address.
    if (own && !anchor?.moved) return own;
    const el = anchor ? (resolveAnchor(anchor)?.el ?? null) : null;
    if (el) this.mirrors.set(id, new WeakRef(el));
    return el;
  }
}
