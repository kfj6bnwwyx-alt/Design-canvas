// Some classes aren't part of what an element is but of what it's doing: an entrance's `in`, `is-open`, `active`. A
// selector that names one stops finding the element when the class goes, so an edit recorded against it can't be found
// later. The page's class changes are watched, and a class that was just added, or that has been seen taken off, is
// left out of selectors (snapshot.ts); the tag, the other classes and the element's place among its siblings still name it.

/** How long a class has to stay before it's taken for the element's own, in ms. */
const SETTLED = 2000;

export class ClassChanges {
  /** For each element, each class that was added (when) or taken off (never taken for settled). */
  private readonly seen = new WeakMap<Element, Map<string, number>>();

  constructor(private readonly now: () => number = () => performance.now()) {}

  /** The element's class attribute went from `before` to `after`. */
  note(el: Element, before: string | null, after: string | null): void {
    const was = new Set((before ?? '').split(/\s+/).filter(Boolean));
    const is = new Set((after ?? '').split(/\s+/).filter(Boolean));
    const seen = this.seen.get(el) ?? new Map<string, number>();
    // One that has come and gone stays so, whenever it's back.
    for (const c of is) if (!was.has(c) && seen.get(c) !== Number.POSITIVE_INFINITY) seen.set(c, this.now());
    for (const c of was) if (!is.has(c)) seen.set(c, Number.POSITIVE_INFINITY);
    this.seen.set(el, seen);
  }

  /** Whether naming this class on this element would stop working when the page next changes it. */
  isVolatile(el: Element, cls: string): boolean {
    const at = this.seen.get(el)?.get(cls);
    return at !== undefined && (at === Number.POSITIVE_INFINITY || this.now() - at < SETTLED);
  }

  /** Watch a page's class changes, from now. */
  watch(root: Node): void {
    new MutationObserver((records) => {
      for (const r of records)
        if (r.target instanceof Element) this.note(r.target, r.oldValue, r.target.getAttribute('class'));
    }).observe(root, { subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true });
  }
}

/** The page's own, shared by every selector made in it. */
export const classChanges = new ClassChanges();
