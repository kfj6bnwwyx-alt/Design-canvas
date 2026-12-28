import { type AnchorRef, resolveAnchor } from './anchors.ts';
import { real } from './unshadowed.ts';

/** Ids aren't looked through for gone elements before there are this many. */
const SWEEP_FROM = 1000;

type Ref = Pick<WeakRef<Element>, 'deref'>;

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
  private readonly byId = new Map<string, Ref>();
  private readonly mirrors = new Map<string, WeakRef<Element>>();
  /** How many ids were left when they were last looked through. */
  private swept = 0;

  constructor(private readonly refTo: (el: Element) => Ref = (el) => new WeakRef(el)) {}

  idOf(el: Element): string {
    let id = this.ids.get(el);
    if (!id) {
      id = `${this.session}-${this.nextId++}`;
      this.ids.set(el, id);
      this.byId.set(id, this.refTo(el));
      this.sweep();
    }
    return id;
  }

  /** Every row of an element tree has an id, so those of elements that are gone mustn't pile up. */
  private sweep(): void {
    if (this.byId.size < Math.max(SWEEP_FROM, this.swept * 2)) return;
    for (const [id, ref] of this.byId) if (!ref.deref()) this.byId.delete(id);
    this.swept = this.byId.size;
  }

  /** One of this page's own elements. */
  own(id: string): Element | null {
    return this.byId.get(id)?.deref() ?? null;
  }

  /** An own element, or else a mirror: remembered, or found now by its anchor. */
  find(id: string, anchor?: AnchorRef): Element | null {
    const own = this.own(id);
    if (own && real(own, 'isConnected')) return own;
    const known = this.mirrors.get(id)?.deref();
    if (known && real(known, 'isConnected')) return known;
    // One of its own that has left the page is still the answer, unless the page has moved to another address.
    if (own && !anchor?.moved) return own;
    const el = anchor ? (resolveAnchor(anchor)?.el ?? null) : null;
    if (el) this.mirrors.set(id, new WeakRef(el));
    return el;
  }
}
