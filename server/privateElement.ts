// An element as it was recorded for an edit, a comment or a line's end, as others are given it. The inspector leaves out
// what is private as it writes one down (src/inspector/elementMarkup.ts); this is for what was written before it did,
// before its page marked it, or before the project named it (`.canvas/private.json`). All there is to go by is the
// element's own markup and its selector, which names what it is in, so a selector of the project's that asks for more (a
// place among siblings) can't be answered here: the page is what leaves those out.

import { isTraversal, parse as parseCss, type Selector } from 'css-what';
import {
  type DefaultTreeAdapterMap,
  html as html5,
  parseFragment,
  serialize,
  defaultTreeAdapter as tree,
} from 'parse5';
import type { BoardEnd, BoardNotes } from '../src/shared/boardNotes.ts';
import type { AskRequest } from '../src/shared/claude.ts';
import type { Thread } from '../src/shared/comment.ts';
import type { Edit } from '../src/shared/edit.ts';
import type { NamedThing } from '../src/shared/names.ts';
import { isMasked, MASKED, maskText, saysPrivate } from '../src/shared/privacy.ts';
import { inside, isElement, isText, maskTree, maskWhole, typedIn, withoutSecrets } from './privateHtml.ts';
import { selectedIn, withoutPlaces } from './privateSelect.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];
type Fragment = DefaultTreeAdapterMap['documentFragment'];

/** What an element was recorded as; `selector` says what it is in. */
interface Recorded {
  selector?: string;
  text: string;
  html: string;
}

const NONE: readonly string[] = [];

/* ------------------------------------------------------------------ what it is in, by its selector */

/** An element that has what one level of a recorded selector says: its tag, id and classes. */
function levelOf(parts: Selector[]): Element {
  let tag = 'div';
  const attrs: { name: string; value: string }[] = [];
  const classes: string[] = [];
  for (const part of parts) {
    if (part.type === 'tag') tag = part.name;
    else if (part.type === 'attribute' && part.name === 'class') classes.push(part.value);
    else if (part.type === 'attribute') attrs.push({ name: part.name, value: part.value });
  }
  if (classes.length) attrs.push({ name: 'class', value: classes.join(' ') });
  return tree.createElement(tag, html5.NS.HTML, attrs);
}

/** One tree's part of a selector (`section > p.who`), each level in the one before it. */
function levels(selector: string): Element[] {
  const out: Selector[][] = [[]];
  for (const part of parseCss(selector)[0]) {
    if (isTraversal(part)) out.push([]);
    else out.at(-1)?.push(part);
  }
  return out.map(levelOf);
}

/** What the element is in, a tree for each shadow root on the way, and the innermost of them; the element itself isn't. */
function around(selector: string): { trees: Fragment[]; at: Fragment | Element } {
  const trees: Fragment[] = [];
  let at: Fragment | Element = tree.createDocumentFragment();
  try {
    const scopes = selector.split('>>>').map(levels);
    scopes.at(-1)?.pop();
    for (const scope of scopes) {
      at = tree.createDocumentFragment();
      trees.push(at);
      for (const level of scope) {
        tree.appendChild(at, level);
        at = level;
      }
    }
  } catch {
    // Not a selector the canvas wrote: the element's own markup is all there is.
    trees.push(at as Fragment);
  }
  return { trees, at };
}

/* ------------------------------------------------------------------ the element */

/** Leaves out of an element's markup what is private in it, or all of it where what it is in is. */
function leaveOut(root: Fragment, selector: string, selectors: readonly string[]): void {
  const named = withoutPlaces(selectors);
  const { trees, at } = around(selector);
  for (const child of [...root.childNodes]) {
    tree.detachNode(child);
    tree.appendChild(at, child);
  }
  const own = new Set(at.childNodes);
  const outside = trees.flatMap((t) => [...selectedIn(t, named)]).some((el) => !isInside(el, own));
  if (outside) for (const node of own) if (isElement(node)) maskWhole(node);
  if (!outside) maskTree(trees.at(-1) as Fragment, named);
  root.childNodes = [...at.childNodes];
}

function isInside(el: Element, own: ReadonlySet<Node>): boolean {
  for (let at: Node | null = el; at; at = 'parentNode' in at ? at.parentNode : null) if (own.has(at)) return true;
  return false;
}

/**
 * An element's markup as others are given it: what the inspector writes already, so that comes back as it is, and what
 * was recorded before it did is taken down. `selectors` are the project's.
 */
export function quietHtml(html: string, selector = '', selectors: readonly string[] = NONE): string {
  if (!html) return html;
  const root = parseFragment(html);
  const before = serialize(root);
  leaveOut(root, selector, selectors);
  withoutSecrets(root, true);
  const after = serialize(root);
  return after === before ? html : after;
}

/** An element as it was recorded, its text and markup as others are given them. */
export function quietElement<T extends Recorded>(el: T, selectors: readonly string[] = NONE): T {
  const html = quietHtml(el.html, el.selector, selectors);
  // Its markup is what says whether the text is of something marked, or has something marked in it.
  const less = html !== el.html || saysPrivate(html);
  if (!less || isMasked(el.text)) return html === el.html ? el : { ...el, html };
  return { ...el, html, text: quietText(html, el.text) };
}

/** The text as the markup now has it: all of it in blocks for a marked element, else what its markup still says. */
function quietText(html: string, text: string): string {
  if (saysPrivate(html)) return maskText(text);
  const said = (node: Node): string => (isText(node) ? node.value : inside(node).map(said).join(''));
  const root = parseFragment(html);
  const first = inside(root).find(isElement);
  const typed = !!first && first.namespaceURI === html5.NS.HTML && typedIn(first);
  return typed ? '' : said(root).includes('█') ? said(root).replace(/\s+/g, ' ').trim() : text;
}

/** Whether something in an element was left out for being private. */
export const isPrivate = (el: { text?: string; html?: string } | undefined): boolean =>
  !!el && (!!el.html?.includes(MASKED) || !!el.text?.includes('█'));

/* ------------------------------------------------------------------ what Claude is given */

/** An edit as Claude is given it. */
export const quietEdit = (e: Edit, selectors: readonly string[] = NONE): Edit =>
  e.element ? ({ ...e, element: quietElement(e.element, selectors) } as Edit) : e;

/** A comment thread, the element it is on as Claude is given it. */
export const quietThread = (t: Thread, selectors: readonly string[] = NONE): Thread =>
  t.anchor.kind === 'element' ? { ...t, anchor: quietElement(t.anchor, selectors) } : t;

/** A request, the element it is about as Claude is given it. */
export const quietAsk = (ask: AskRequest, selectors: readonly string[] = NONE): AskRequest =>
  ask.target?.element
    ? { ...ask, target: { ...ask.target, element: quietElement(ask.target.element, selectors) } }
    : ask;

/** The text of an element with no markup recorded: its selector makes some, of what that says it is. */
const quietTextOf = (selector: string, text: string, selectors: readonly string[]): string =>
  quietElement({ selector, text, html: markupOf(selector) }, selectors).text;

/** An element at a line's end. */
function quietEnd(end: BoardEnd, selectors: readonly string[]): BoardEnd {
  if (!('element' in end) || !end.element) return end;
  const { selector } = end.element;
  const text = quietTextOf(selector, end.element.text, selectors);
  return text === end.element.text ? end : { ...end, element: { selector, text } };
}

/** An element's name on the canvas, which starts with its text: one left out is called by its tag, as the board does. */
export function quietName(named: NamedThing, selectors: readonly string[] = NONE): NamedThing {
  const { selector, page, device } = named;
  if (named.kind !== 'element' || !selector || !named.text) return named;
  const text = quietTextOf(selector, named.text, selectors);
  if (text === named.text) return named;
  const tag = /[^\s>]+$/.exec(selector)?.[0].match(/^[a-z][\w-]*/i)?.[0] ?? 'element';
  return { ...named, text, name: [tag, page, device].join(' · ') };
}

function markupOf(selector: string): string {
  try {
    const own = levels(selector.split('>>>').at(-1) ?? '').at(-1);
    const root = tree.createDocumentFragment();
    if (own) tree.appendChild(root, own);
    return serialize(root);
  } catch {
    return '<div></div>';
  }
}

/** The board's notes and lines, what a line's end is on as Claude is given it. */
export const quietBoardNotes = <T extends BoardNotes | null>(notes: T, selectors: readonly string[] = NONE): T =>
  notes && {
    ...notes,
    lines: notes.lines.map((l) => ({ ...l, from: quietEnd(l.from, selectors), to: quietEnd(l.to, selectors) })),
  };
