// What is outside a mark can still say what is in it: a label that names the marked field by its id, a page title with
// the marked name in it. A snapshot leaves those pieces out too (pageSerialize.ts).

import { MASKED, maskText, PRIVATE_MARKS } from '../shared/privacy.ts';
import { holdsPrivate, leavingOut, underPrivate } from './pagePrivate.ts';

/** Attributes that name other elements by their ids. */
const REFERS = new Set([
  ...['for', 'form', 'list', 'headers', 'itemref', 'popovertarget', 'commandfor', 'aria-labelledby'],
  ...['aria-describedby', 'aria-controls', 'aria-owns', 'aria-details', 'aria-errormessage', 'aria-flowto'],
  'aria-activedescendant',
]);
const LINKS = new Set(['href', 'xlink:href']);

/** A text shorter than this is in every other word. */
const LEAST = 3;
const MOST = 500;

/** The texts a page shows under its marks, longest first, so a name is taken before a part of it. */
function markedTexts(doc: Document): string[] {
  const said = new Set<string>();
  const marks = [...PRIVATE_MARKS, `[${MASKED}]`, ...leavingOut()].join(',');
  for (const el of doc.querySelectorAll(marks)) {
    const walk = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walk.nextNode(); node && said.size < MOST; node = walk.nextNode()) {
      const text = (node.nodeValue ?? '').replace(/\s+/g, ' ').trim();
      if (text.length >= LEAST && !/^\d{1,3}$/.test(text)) said.add(text);
    }
  }
  return [...said].sort((a, b) => b.length - a.length);
}

/** What a page's marks have around them, or null on a page with none. */
export class PrivateEchoes {
  private constructor(private readonly texts: string[]) {}

  static of(doc: Document): PrivateEchoes | null {
    return holdsPrivate(doc) ? new PrivateEchoes(markedTexts(doc)) : null;
  }

  /** A title's or a `<meta>`'s text with what the marks say in it as blocks. */
  quiet(text: string): string {
    let out = text;
    for (const said of this.texts) out = out.replaceAll(said, maskText(said));
    return out;
  }
}

/** The page's title, as the board and Claude are told it. */
export const pageTitle = (doc: Document = document): string => PrivateEchoes.of(doc)?.quiet(doc.title) ?? doc.title;

/** An attribute's value without the ids of marked elements; null when nothing is left of it. */
export function quietRefs(el: Element, name: string, value: string): string | null {
  const root = el.getRootNode() as Document | ShadowRoot;
  const marked = (id: string) => {
    const target = root.getElementById?.(id);
    return !!target && underPrivate(target);
  };
  if (LINKS.has(name)) return value.startsWith('#') && marked(value.slice(1)) ? null : value;
  if (!REFERS.has(name)) return value;
  const kept = value.split(/\s+/).filter((id) => id && !marked(id));
  return kept.length ? kept.join(' ') : null;
}
