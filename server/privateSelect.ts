// The elements the project's private selectors (`.canvas/private.json`) name in a page's markup, on the server, where
// no browser is there to ask. What it can't follow just as a browser does it names, and nobody may go on without it: a
// selector passed over would be a private text published, with the person told it was left out. So each kind of thing a
// selector may say is let in here by name, and what depends on a page being open (`:hover`, `:checked`) is not.

import { compile, type Options } from 'css-select';
import { parse as parseCss, type Selector, stringify } from 'css-what';
import type { DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

const isElement = (node: Node): node is Element => 'attrs' in node;
const childrenOf = (node: Node): Node[] => ('childNodes' in node ? node.childNodes : []);
const attribute = (el: Element, name: string) => el.attrs.find((a) => a.name.toLowerCase() === name.toLowerCase());
const textOf = (node: Node): string =>
  node.nodeName === '#text' && 'value' in node ? node.value : childrenOf(node).map(textOf).join('');

/** parse5's own tree, read as css-select reads one. Names as HTML compares them, in letters of either case. */
const PARSE5: NonNullable<Options<Node, Element>['adapter']> = {
  isTag: isElement,
  getAttributeValue: (el, name) => attribute(el, name)?.value,
  hasAttrib: (el, name) => attribute(el, name) !== undefined,
  getChildren: childrenOf,
  getName: (el) => el.tagName.toLowerCase(),
  getParent: (el) => (el.parentNode && isElement(el.parentNode) ? el.parentNode : null),
  getSiblings: (node) => ('parentNode' in node && node.parentNode ? childrenOf(node.parentNode) : [node]),
  getText: textOf,
  removeSubsets: (nodes) => nodes,
};

/** Told from the markup alone. The rest are a state, a part no element is, or no CSS at all. */
const FROM_MARKUP = new Set([
  ...['not', 'is', 'where', 'has', 'root', 'empty', 'first-child', 'last-child', 'only-child', 'first-of-type'],
  ...['last-of-type', 'only-of-type', 'nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type'],
]);
const COMBINATORS = new Set(['child', 'descendant', 'adjacent', 'sibling']);
const PLAIN = new Set(['tag', 'universal', 'attribute']);

function followsPart(part: Selector): boolean {
  if ('namespace' in part && part.namespace !== null) return false;
  if (part.type === 'attribute' && part.action === 'not') return false; // jQuery's own
  if (PLAIN.has(part.type) || COMBINATORS.has(part.type)) return true;
  if (part.type !== 'pseudo' || !FROM_MARKUP.has(part.name)) return false;
  // `:has(> a)` starts with a combinator by right.
  if (Array.isArray(part.data)) return follows(part.data, part.name === 'has');
  return !part.name.startsWith('nth-') || /^[\s\dn+-]+$|^\s*(odd|even)\s*$/i.test(part.data ?? '');
}

/** Whether every part of a list of selectors is one of those above, none of them starting or ending in the air. */
const follows = (list: Selector[][], relative = false): boolean =>
  list.length > 0 && list.every((s) => whole(s, relative));

function whole(parts: Selector[], relative: boolean): boolean {
  const [first, last] = [parts.at(0), parts.at(-1)];
  if (!first || !last || COMBINATORS.has(last.type)) return false;
  return (relative || !COMBINATORS.has(first.type)) && parts.every(followsPart);
}

const compiled = (list: Selector[][], quirksMode: boolean) =>
  compile<Node, Element>(list, { adapter: PARSE5, quirksMode, relativeSelector: false, cacheResults: false });

/**
 * Whether the text has only what CSS writes a selector with, since css-what takes more (`..a`, `.a!b`, `.1a`): looked
 * at with its escapes, strings and attributes taken out, which say anything they like.
 */
function isCss(selector: string): boolean {
  const bare = selector
    .replace(/\\([\da-f]{1,6}\s?|.)/gi, 'x')
    .replace(/"[^"]*"|'[^']*'/g, 'x')
    .replace(/\[[^\]]*\]/g, '[]');
  return /^[\w\u00a0-\uffff\s.#[\]()>+~*:,-]*$/.test(bare) && !/[.#](?![a-z_\u00a0-\uffff-])|[.#]-\d|::/i.test(bare);
}

/** A selector as this reads it, or null where it can't be followed. */
function read(selector: string): Selector[][] | null {
  try {
    const list = isCss(selector) ? parseCss(selector) : [];
    if (!follows(list)) return null;
    compiled(list, false);
    return list;
  } catch {
    return null;
  }
}

/** The first of the project's selectors that can't be followed here; undefined where all can. */
export const unfollowedSelector = (selectors: readonly string[]): string | undefined =>
  selectors.find((s) => read(s) === null);

/** Each tree of a page: its own, and what each template holds, which is how an open shadow root is written. */
function trees(root: Node): Node[] {
  const inner = (node: Node): Node[] => [
    ...('content' in node ? trees(node.content) : []),
    ...childrenOf(node).flatMap(inner),
  ];
  return [root, ...inner(root)];
}

/** The elements of a page the selectors name, those in open shadow roots too. Throws for one it can't follow. */
export function selectedIn(root: Node, selectors: readonly string[]): Set<Element> {
  const found = new Set<Element>();
  const quirks = 'mode' in root && root.mode === 'quirks';
  const tests = selectors.map((selector) => {
    const list = read(selector);
    if (!list) throw new Error(`“${selector}” can’t be followed in a saved page.`);
    return compiled(list, quirks);
  });
  const visit = (node: Node): void => {
    if (isElement(node) && tests.some((test) => test(node))) found.add(node);
    for (const child of childrenOf(node)) visit(child);
  };
  if (tests.length) for (const tree of trees(root)) visit(tree);
  return found;
}

const NEEDS_SIBLINGS = /^(root|empty|(first|last|only|nth).*)$/;
const asksPlace = (part: Selector): boolean =>
  part.type === 'adjacent' ||
  part.type === 'sibling' ||
  (part.type === 'pseudo' &&
    (NEEDS_SIBLINGS.test(part.name) || (Array.isArray(part.data) && part.data.some((list) => list.some(asksPlace)))));

/** Those of the selectors, or of the lists in them, that an element and what it is in can answer without its siblings. */
export const withoutPlaces = (selectors: readonly string[]): string[] =>
  selectors.flatMap((selector) => {
    const list = (read(selector) ?? []).filter((parts) => !parts.some(asksPlace));
    return list.length ? [stringify(list)] : [];
  });
