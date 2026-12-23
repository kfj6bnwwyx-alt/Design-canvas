// What the page has changed lately, for `Esc` (escapeKey.ts). A menu that closes on `Esc` and says nothing of itself (no
// `aria-expanded`, no popover) is told apart from one that was never open by what the key closed: something the page
// had touched, that was showing and took the pointer, and isn't any more a moment after its handlers ran. It may be
// placed over the page or stand in its flow, and may have been opened by a press, by the pointer coming over it or by a
// timer. The page is watched from the first sign of someone in it, for what changes, never walked: only the last
// `MOST_TOUCHED` things touched are looked at, and `showing` of pageLayer.ts decides whether one is showing.

import { type LayerEnv, showing } from './pageLayer.ts';

/** A page's window with the classes of its own realm, which a frame's elements are made of. */
export type PageWindow = Window & typeof globalThis;

const MOST_TOUCHED = 200;
/** Of an element whose class or attribute changed, how many children are looked at too: the menu in an `.open` item. */
const CHILDREN = 6;
/** How far up from a touched element its positioned box is looked for. */
const LEVELS = 8;
/** At most this many candidates are tested for showing: each costs a few hit tests. */
const MOST_TESTED = 24;

const CHANGES: MutationObserverInit = {
  subtree: true,
  childList: true,
  attributes: true,
  attributeFilter: ['class', 'style', 'hidden', 'open', 'data-state', 'data-open', 'aria-hidden'],
};

/** Whether the box is placed over the page by itself: fixed, or absolute with a z-index of its own. */
function positioned(win: PageWindow, el: Element): boolean {
  const style = win.getComputedStyle(el);
  return (
    style.position === 'fixed' || (style.position === 'absolute' && style.zIndex !== 'auto' && style.zIndex !== '')
  );
}

/** The nearest positioned box in or around `el`, if there's one close. */
function placedAround(win: PageWindow, el: Element): Element | null {
  let at: Element | null = el;
  for (let i = 0; i < LEVELS && at && at !== win.document.documentElement; i++, at = at.parentElement) {
    if (positioned(win, at)) return at;
  }
  return null;
}

/** The window as `showing` looks at it: its own size and its own document's hit tests. */
const envOf = (win: PageWindow): LayerEnv => ({
  win: { width: win.innerWidth, height: win.innerHeight },
  query: () => [],
  hit: (x, y, scope) => scope.elementsFromPoint(x, y),
});

/** Something the page had showing, and what tells whether it closed. */
export interface Shown {
  el: Element;
  /** Placed over the page by itself, rather than standing in its flow. */
  placed: boolean;
  parent: Element | null;
  /** How many children its parent had: one swapped for another (a ticker, a list drawn again) isn't one closed. */
  siblings: number;
}

export class OpenedSince {
  private observer: MutationObserver | null = null;
  /** What was touched, the latest last. */
  private touched = new Set<Element>();
  private readonly visible: (el: Element) => boolean;

  constructor(
    private readonly win: PageWindow,
    /** Whether something is showing over the page, taking the pointer. */
    visible?: (el: Element) => boolean,
  ) {
    this.visible = visible ?? ((el) => showing(el, envOf(win)));
  }

  /** Start watching, if not already: from here on the page's changes are noted. */
  arm(): void {
    if (this.observer || !this.win.MutationObserver) return;
    const observer = new this.win.MutationObserver((records) => this.note(records));
    this.observer = observer;
    observer.observe(this.win.document.documentElement, CHANGES);
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.touched.clear();
  }

  private note(records: MutationRecord[]): void {
    for (const r of records) {
      if (r.type === 'attributes') this.touch(r.target);
      else for (const n of r.addedNodes) this.touch(n);
    }
  }

  private touch(node: Node): void {
    if (!(node instanceof this.win.Element)) return;
    this.touched.delete(node);
    this.touched.add(node);
    if (this.touched.size <= MOST_TOUCHED) return;
    const [oldest] = this.touched;
    this.touched.delete(oldest);
  }

  /** What may have opened with a change to `el`: the box placed over the page around it, itself, and its children. */
  private around(el: Element): Element[] {
    const box = placedAround(this.win, el);
    return [...(box ? [box] : []), el, ...Array.from(el.children).slice(0, CHILDREN)];
  }

  /** What the page changed lately and has showing now, taking the pointer: the latest first, a few at most. */
  candidates(): Shown[] {
    this.note(this.observer?.takeRecords() ?? []);
    const found = new Set<Element>();
    for (const el of [...this.touched].reverse()) {
      if (!el.isConnected) {
        this.touched.delete(el);
        continue;
      }
      for (const one of this.around(el)) if (found.size < MOST_TESTED) found.add(one);
      if (found.size >= MOST_TESTED) break;
    }
    return [...found].filter(this.visible).map((el) => ({
      el,
      placed: positioned(this.win, el),
      parent: el.parentElement,
      siblings: el.parentElement?.childElementCount ?? 0,
    }));
  }

  /** Whether something that was showing has closed: hidden, or taken out with nothing put in its place. */
  closed({ el, placed, parent, siblings }: Shown): boolean {
    if (el.isConnected) return !this.visible(el);
    return placed || (!!parent?.isConnected && parent.childElementCount < siblings);
  }
}
