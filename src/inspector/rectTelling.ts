// When the board is told where the picked element has got to, between its snapshots. The bar there goes with a
// scroll, in use or not, but a page moving the element by itself (a marquee, a carousel, a late layout) mustn't close
// what's open in it, so the board is told which it was, and of such a move only now and then.

import type { Rect } from '../shared/protocol.ts';
import { real } from './unshadowed.ts';

/** Ms between two boxes told of an element moving by itself: about 10 a second. */
export const EVERY = 100;

export class BoxTelling {
  private box = '';
  private scroll = '';
  private at = Number.NEGATIVE_INFINITY;

  /** The board has been told this box, whatever was said with it. */
  told(rect: Rect, scroll: string, now: number): void {
    this.box = JSON.stringify(rect);
    this.scroll = scroll;
    this.at = now;
  }

  /** What to say of the box as it is now: nothing, that it moved, or to ask again in `wait` ms. */
  ask(rect: Rect, scroll: string, now: number): null | { scrolled: boolean } | { wait: number } {
    if (JSON.stringify(rect) === this.box) {
      // A scroll that didn't move it (it's fixed, or stuck) isn't one a later move came from.
      this.scroll = scroll;
      return null;
    }
    const scrolled = scroll !== this.scroll;
    if (!scrolled && now - this.at < EVERY) return { wait: this.at + EVERY - now };
    this.told(rect, scroll, now);
    return { scrolled };
  }
}

/** What holds `el` as it's drawn: the slot it's put in, else its parent, out of a shadow tree to its host. */
function holder(el: Element): Element | null {
  const slot = real(el, 'assignedSlot');
  if (slot) return slot;
  const parent = real(el, 'parentNode');
  if (parent instanceof ShadowRoot) return parent.host;
  return parent instanceof Element ? parent : null;
}

/**
 * How far the page, and each box of it that holds `el`, is scrolled: it differs once one of them has been. Read
 * rather than listened for, since a scroll inside a shadow tree is heard by nobody outside it.
 */
export function scrolledTo(el: Element): string {
  let offsets = '';
  for (let box = holder(el); box; box = holder(box)) {
    const top = real(box, 'scrollTop');
    const left = real(box, 'scrollLeft');
    if (top || left) offsets += `${offsets.length}:${top},${left};`;
  }
  return offsets;
}
