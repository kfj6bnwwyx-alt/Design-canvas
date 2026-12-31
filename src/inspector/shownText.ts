// An element's text as a reader sees it, for showing its name (`ElementSnapshot.shown`). `text` comes from
// `textContent`, which puts nothing between blocks; it is what finds the element again, so it stays as it is.

import { clip, ELEMENT_TEXT_LIMIT } from '../shared/text.ts';
import { saysLess } from './elementMarkup.ts';

/** What was last read of each element, for one the app has since taken out. */
const read = new WeakMap<Element, { text: string; shown: string }>();

/** The element's text as laid out, where that reads differently from `text`. */
function shownFor(el: Element, text: string): string | undefined {
  // Out of the page there's no layout, and `innerText` is `textContent` again.
  if (!el.isConnected) {
    const last = read.get(el);
    return last?.text === text ? last.shown : undefined;
  }
  // `text` leaves out what is marked private or typed, and the layout would say it.
  if (saysLess(el)) return undefined;
  // Absent on an `svg`'s shapes and in a test's DOM; empty on an element that shows nothing.
  // biome-ignore lint/performance/useDomNodeTextContent: the layout's breaks are the point; `textContent` has none.
  const laid = (el as { innerText?: unknown }).innerText;
  if (typeof laid !== 'string') return undefined;
  const shown = clip(laid.replace(/\s+/g, ' ').trim(), ELEMENT_TEXT_LIMIT);
  if (!shown || shown === text) return undefined;
  read.set(el, { text, shown });
  return shown;
}

/** The snapshot with `shown` set, where there is one to set. */
export function withShown<T extends { text: string; shown?: string }>(el: Element, snapshot: T): T {
  const shown = shownFor(el, snapshot.text);
  return shown ? { ...snapshot, shown } : snapshot;
}
