// The elements the project's private selectors (`.canvas/private.json`) name in a page's markup, on the server, where
// no browser is there to ask. What it can't follow just as a browser does it names, and nobody may go on without it: a
// selector passed over would be a private text published, with the person told it was left out. So each kind of thing a
// selector may say is let in here by name, and what depends on a page being open (`:hover`, `:checked`) is not.

import { compile, type Options } from 'css-select';
import { parse as parseCss, type Selector } from 'css-what';
import type { DefaultTreeAdapterMap } from 'parse5';
import { childPlaces, readNth } from './childPlaces.ts';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

const isElement = (node: Node): node is Element => 'attrs' in node;
const childrenOf = (node: Node): Node[] => ('childNodes' in node ? node.childNodes : []);
const attribute = (el: Element, name: string) => el.attrs.find((a) => a.name.toLowerCase() === name.toLowerCase());
const textOf = (node: Node): string =>
  node.nodeName === '#text' && 'value' in node ? node.value : childrenOf(node).map(textOf).join('');

/** The template an open shadow root is written as: a browser takes it away, so it is no child of its host. */
const isOpenRoot = (node: Node): boolean => isElement(node) && !!attribute(node, 'shadowrootmode');
const shownIn = (node: Node): Node[] => {
  const all = childrenOf(node);
  return all.some(isOpenRoot) ? all.filter((child) => !isOpenRoot(child)) : all;
};

/**
 * How much of a page its selectors may look at between them, in steps to an element, its parent or those beside it.
 * Steps, not time, so a busy machine changes nothing: all of them take the server from about half a second to a second
 * and a quarter, by the kind of step. An ordinary selector takes a few for each element, a place
 * in a list too (childPlaces.ts), but `.a ~ * ~ * ~ b` goes over a long list again and again, as `body:has(.a) p` does
 * over a whole page, and nothing else the canvas does goes on meanwhile.
 */
const MAX_STEPS = 100_000_000;
class TooSlow extends Error {}

/** Selectors that took all of that on a page, until the canvas ends: from then on one is as one that can't be followed. */
const slow = new Set<string>();
const slowHeard = new Set<() => void>();

/** Call `heard` when a selector turns out to take too long. Returns a function that stops listening. */
export function onSlowSelector(heard: () => void): () => void {
  slowHeard.add(heard);
  return () => slowHeard.delete(heard);
}

function foundSlow(selector: string): void {
  if (slow.has(selector)) return;
  slow.add(selector);
  for (const heard of slowHeard) heard();
}

/** The steps taken on one page by each selector, and by all of them. */
class Spent {
  private all = 0;
  private readonly by = new Map<string, number>();

  take(selector: string, steps: number): void {
    this.all += steps;
    this.by.set(selector, (this.by.get(selector) ?? 0) + steps);
    if (this.all > MAX_STEPS) throw new TooSlow();
  }

  /** The one that took the most. */
  most = (): string => [...this.by].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}

type Places = ReturnType<typeof childPlaces>;

/** parse5's own tree, read as css-select reads one, in so many steps. Names as HTML compares them, in either case. */
function parse5Tree(take: (steps: number) => void, places: Places): NonNullable<Options<Node, Element>['adapter']> {
  const step = <T>(value: T, size = 1): T => {
    take(size);
    return value;
  };
  const listed = (nodes: Node[]) => step(nodes, 1 + nodes.length);
  return {
    isTag: (node): node is Element => step(isElement(node)),
    getAttributeValue: (el, name) => step(attribute(el, name)?.value),
    hasAttrib: (el, name) => step(attribute(el, name) !== undefined),
    getChildren: (node) => listed(shownIn(node)),
    getName: (el) => step(el.tagName.toLowerCase()),
    getParent: (el) => step(el.parentNode && isElement(el.parentNode) ? el.parentNode : null),
    getSiblings: (node) => listed('parentNode' in node && node.parentNode ? shownIn(node.parentNode) : [node]),
    prevElementSibling: (node) => (isElement(node) ? places.before(node) : null),
    getText: textOf,
    removeSubsets: (nodes) => nodes,
  };
}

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
  return !part.name.startsWith('nth-') || readNth(part.data ?? '') !== null;
}

/** Whether every part of a list of selectors is one of those above, none of them starting or ending in the air. */
const follows = (list: Selector[][], relative = false): boolean =>
  list.length > 0 && list.every((s) => whole(s, relative));

function whole(parts: Selector[], relative: boolean): boolean {
  const [first, last] = [parts.at(0), parts.at(-1)];
  if (!first || !last || COMBINATORS.has(last.type)) return false;
  return (relative || !COMBINATORS.has(first.type)) && parts.every(followsPart);
}

/** The most combinators in one selector, those in its brackets too, and how deep the brackets may go. */
const MOST_STEPS_APART = 8;
const DEEPEST = 3;

const listsIn = (part: Selector): Selector[][] => ('data' in part && Array.isArray(part.data) ? part.data : []);
const isHas = (part: Selector) => part.type === 'pseudo' && part.name === 'has';

/** Whether a selector is one a person would write: no `:has()` in another, as no browser takes, few steps and brackets. */
function isBounded(parts: Selector[], depth = 0, inHas = false): boolean {
  if (depth > DEEPEST || (inHas && parts.some(isHas))) return false;
  return parts.every((part) => listsIn(part).every((list) => isBounded(list, depth + 1, inHas || isHas(part))));
}
const combinatorsIn = (parts: Selector[]): number =>
  parts.reduce(
    (sum, part) => sum + (COMBINATORS.has(part.type) ? 1 : 0) + listsIn(part).reduce((n, l) => n + combinatorsIn(l), 0),
    0,
  );

/** A copy is compiled: the engine puts the parts of what it is given in an order of its own. */
function compiled(list: Selector[][], quirksMode: boolean, take: (steps: number) => void = () => {}) {
  const places = childPlaces(shownIn, take);
  return compile<Node, Element>(structuredClone(list), {
    adapter: parse5Tree(take, places),
    pseudos: places.pseudos,
    quirksMode,
    relativeSelector: false,
    cacheResults: false,
  });
}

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
    if (!follows(list) || !list.every((parts) => isBounded(parts) && combinatorsIn(parts) <= MOST_STEPS_APART))
      return null;
    compiled(list, false);
    return list;
  } catch {
    return null;
  }
}

/** The first of the project's selectors that can't be followed here; undefined where all can. */
export const unfollowedSelector = (selectors: readonly string[]): string | undefined =>
  selectors.find((s) => read(s) === null);

/** The first that took too long on a page, since the canvas started. */
export const slowSelector = (selectors: readonly string[]): string | undefined => selectors.find((s) => slow.has(s));

/** Each tree of a page: its own, and what each template holds, which is how an open shadow root is written. */
function trees(root: Node): Node[] {
  const inner = (node: Node): Node[] => [
    ...('content' in node ? trees(node.content) : []),
    ...childrenOf(node).flatMap(inner),
  ];
  return [root, ...inner(root)];
}

/** One selector's test of an element. Throws for one that can't be followed, or takes too long to be, naming it. */
function testOf(selector: string, quirks: boolean, spent: Spent): (el: Element) => boolean {
  const list = read(selector);
  if (!list) throw new Error(`“${selector}” can’t be followed in a saved page.`);
  const test = compiled(list, quirks, (steps) => spent.take(selector, steps));
  return (el) => {
    try {
      return test(el);
    } catch (err) {
      if (!(err instanceof TooSlow)) throw err;
      const most = spent.most();
      foundSlow(most);
      throw new Error(`“${most}” in .canvas/private.json takes too long to follow in this page. Write a simpler one.`);
    }
  };
}

/** The elements of a page the selectors name, those in open shadow roots too. Throws where one can't be told. */
export function selectedIn(root: Node, selectors: readonly string[]): Set<Element> {
  const found = new Set<Element>();
  const quirks = 'mode' in root && root.mode === 'quirks';
  const spent = new Spent();
  const tests = selectors.map((selector) => testOf(selector, quirks, spent));
  const visit = (node: Node): void => {
    if (isElement(node) && tests.some((test) => test(node))) found.add(node);
    for (const child of childrenOf(node)) visit(child);
  };
  if (tests.length) for (const tree of trees(root)) visit(tree);
  return found;
}
