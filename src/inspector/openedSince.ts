// What the page opened since the last press or key in it, for `Esc` (escapeKey.ts). A menu that closes on `Esc` and says
// nothing of itself (no `aria-expanded`, no popover) is told apart from one that was never open by what was there to
// close: something positioned (fixed, or absolute with a z-index of its own) that changed since the person last
// pressed or typed in the page and is showing over it, taking the pointer. The page is watched from the first press or
// key in it, for what changes, never walked: only what was touched is looked at, and `showing` of pageLayer.ts decides
// whether it is showing. Beyond `MOST_TOUCHED` things touched between two presses nothing is known, and `Esc` is as it was.

import { type LayerEnv, showing } from './pageLayer.ts';

/** A page's window with the classes of its own realm, which a frame's elements are made of. */
export type PageWindow = Window & typeof globalThis;

const MOST_TOUCHED = 200;
/** How far up from a touched element its positioned box is looked for. */
const LEVELS = 8;
/** At most this many candidates are tested for showing: each costs a few hit tests. */
const MOST_TESTED = 12;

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

export class OpenedSince {
  private observer: MutationObserver | null = null;
  private touched = new Set<Element>();
  private overflowed = false;

  constructor(
    private readonly win: PageWindow,
    /** Whether something is showing over the page, taking the pointer. */
    visible?: (el: Element) => boolean,
  ) {
    this.visible = visible ?? ((el) => showing(el, envOf(win)));
  }

  private readonly visible: (el: Element) => boolean;

  /** Start watching, if not already: from here on the page's changes are noted. */
  arm(): void {
    if (this.observer || !this.win.MutationObserver) return;
    const observer = new this.win.MutationObserver((records) => this.note(records));
    this.observer = observer;
    observer.observe(this.win.document.documentElement, CHANGES);
  }

  /** A press or key in the page: what changes from now on is what it opened. */
  reset(): void {
    this.observer?.takeRecords();
    this.touched.clear();
    this.overflowed = false;
  }

  stop(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.touched.clear();
  }

  private note(records: MutationRecord[]): void {
    for (const r of records) {
      if (this.touched.size >= MOST_TOUCHED) {
        this.overflowed = true;
        return;
      }
      if (r.type === 'attributes' && r.target instanceof this.win.Element) this.touched.add(r.target);
      for (const n of r.addedNodes) if (n instanceof this.win.Element) this.touched.add(n);
    }
  }

  /** Whether a box that was showing still is: in the page, and showing over it, taking the pointer. */
  stillShowing(el: Element): boolean {
    return el.isConnected && this.visible(el);
  }

  /**
   * What the page has showing that it opened since the last press or key: positioned boxes that changed since and are
   * showing over the page now, taking the pointer. Empty when nothing is known to have opened.
   */
  candidates(): Element[] {
    this.note(this.observer?.takeRecords() ?? []);
    if (this.overflowed) return [];
    const boxes = new Set<Element>();
    for (const el of this.touched) {
      if (!el.isConnected) continue;
      const box = placedAround(this.win, el);
      if (box) boxes.add(box);
      if (boxes.size >= MOST_TESTED) break;
    }
    return [...boxes].filter((el) => this.visible(el));
  }
}
