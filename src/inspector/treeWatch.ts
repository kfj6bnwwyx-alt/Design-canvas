// The page's elements changing while the Layers tab shows, so the board reads the tree again: elements added or taken
// out, text, and the attributes a row is read from, in the document and its open shadow roots. All only while asked,
// and told at most once a `gap`: at once, then once more for whatever came in between, so a page that never stops
// changing is still heard and its last change is never lost.

import { pageChanged } from './pageStir.ts';
import { ShadowWatch } from './shadowWatch.ts';

/** The least time between two calls of `changed`. */
const TREE_GAP_MS = 500;

/** No `style`: a page animating one would have the tree read again and again for rows that look the same. */
const ROWS: MutationObserverInit = {
  subtree: true,
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: ['class', 'id', 'hidden', 'open', 'role', 'aria-label', 'alt'],
};

export class TreeWatch {
  private stop: (() => void) | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastAt = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly doc: Document,
    private readonly changed: () => void,
    private readonly gap = TREE_GAP_MS,
  ) {}

  /** Whether the board's Layers tab wants to hear of the elements changing. */
  follow(on: boolean): void {
    if (on) this.stop ??= this.listen();
    else this.end();
  }

  private listen(): () => void {
    const observer = new MutationObserver((records) => {
      roots.added(records);
      if (pageChanged(records)) this.soon();
    });
    const roots = new ShadowWatch(observer, ROWS);
    observer.observe(this.doc, ROWS);
    roots.start(this.doc);
    return () => {
      roots.stop();
      observer.disconnect();
    };
  }

  private end(): void {
    this.stop?.();
    this.stop = null;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }

  private soon(): void {
    // A call already waiting covers this change too; putting it off again would starve a busy page.
    if (this.timer !== null) return;
    const wait = Math.max(0, this.lastAt + this.gap - performance.now());
    this.timer = setTimeout(() => {
      this.timer = null;
      this.lastAt = performance.now();
      this.changed();
    }, wait);
  }
}
