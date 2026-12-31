// How a marked element is written into a last-seen snapshot (pageSerialize.ts): of its attributes only what
// `keptUnderMark` lists, and the box it had, so the page keeps its shape with nothing in it that says anything.

import { keptUnderMark, layoutStyle, MASKED } from '../shared/privacy.ts';

/** Drawn from something of their own (a picture, a list's longest choice), so with that gone they'd lose their size. */
const SIZED = new Set(['img', 'canvas', 'svg', 'math', 'video', 'audio', 'select', 'progress', 'meter']);
/** Laid out as inline text once they have nothing to show. */
const PICTURES = new Set(['img', 'canvas', 'svg', 'math', 'video']);

/** What a rule the snapshot can no longer match (by an id, a `data-*`) may have placed the block with. */
const PLACED = [
  ...['position', 'top', 'right', 'bottom', 'left', 'z-index', 'float', 'clear', 'vertical-align', 'transform'],
  ...['margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'order', 'align-self', 'justify-self'],
  ...['flex-grow', 'flex-shrink', 'flex-basis', 'grid-row-start', 'grid-row-end', 'grid-column-start'],
  'grid-column-end',
];
/** What each comes to where nothing sets it: not worth writing. */
const UNSET = new Set(['', 'auto', 'static', 'none', 'normal', '0', '0px', 'baseline', '1']);

/** A marked element's attributes (`marked`), or those of something in one, taken down to what may be kept. */
export function maskAttributes(el: Element, list: Map<string, string>, marked: boolean): void {
  for (const [name, value] of list) {
    const kept = keptUnderMark(el.localName, name, value);
    if (kept === null) list.delete(name);
    else list.set(name, kept);
  }
  if (marked) list.set(MASKED, '');
  if (marked) keepPlace(el, list);
  if (marked || SIZED.has(el.localName)) keepBox(el, list);
}

/** Where the page put a marked element, in case it was by a rule that finds it no more. */
function keepPlace(el: Element, list: Map<string, string>): void {
  const cs = el.ownerDocument.defaultView?.getComputedStyle(el);
  if (!cs || cs.display === 'inline') return;
  // A property's initial value isn't always in `UNSET`; writing it anyway changes nothing.
  const placed = PLACED.map((prop) => [prop, cs.getPropertyValue(prop)]).filter(([, value]) => !UNSET.has(value));
  const shown = cs.display === 'none' || cs.display === 'contents' ? [['display', cs.display]] : [];
  addStyle(list, layoutStyle([...shown, ...placed].map(([prop, value]) => `${prop}:${value}`).join(';')));
}

/**
 * The box the element had, its border box, clipped to it: the blocks for its text may be taller or wider in another
 * font, and a picture or svg is left out. `box-sizing` goes with it, or a padding and a border would be counted twice; an inline element has no box to keep.
 * A picture with no `src` and an alt is laid out as inline text, so it is made an inline block that clips what widens it.
 */
function keepBox(el: Element, list: Map<string, string>): void {
  const { width, height } = el.getBoundingClientRect();
  if (!width && !height) return;
  const inline = el.ownerDocument.defaultView?.getComputedStyle(el).display === 'inline';
  if (inline && !PICTURES.has(el.localName)) return;
  let css = `box-sizing:border-box!important;width:${width}px!important;height:${height}px!important;overflow:hidden!important`;
  if (inline) css += ';display:inline-block!important';
  addStyle(list, css);
}

/** A style's text after what an element's list has. */
export function addStyle(list: Map<string, string>, css: string): void {
  if (!css) return;
  const style = list.get('style') ?? '';
  list.set('style', `${style}${style && !style.trim().endsWith(';') ? ';' : ''}${css}`);
}
