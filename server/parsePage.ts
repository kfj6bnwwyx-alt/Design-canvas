// A page's markup as a tree, within a budget. A parser that does as browsers do opens every `<b>` left open again in each
// `<p>` after it, so 58 KB of them make a tree of 25 million elements: 50 seconds and more, with nothing in the text to
// tell it by. So what the parser makes and looks at is counted, by the tree it writes to.

import { type DefaultTreeAdapterMap, defaultTreeAdapter, parse, parseFragment, type TreeAdapter } from 'parse5';
import { bounded, boundedTo, type Read, spend, TookTooLong } from './readBudget.ts';

type Tree = DefaultTreeAdapterMap;

/** What making an element costs of the read's share, as against looking at one. */
const PER_ELEMENT = 20;
/** Nested deeper than this, whatever walks the tree runs out of stack. */
const DEEPEST = 5000;

/** The usual tree, that spends as it is made. One for each page, as it knows how deep it is. */
function counting(): TreeAdapter<Tree> {
  let depth = 0;
  return {
    ...defaultTreeAdapter,
    createElement: (name, namespace, attrs) => {
      spend(PER_ELEMENT);
      return defaultTreeAdapter.createElement(name, namespace, attrs);
    },
    getTagName: (element) => {
      spend();
      return defaultTreeAdapter.getTagName(element);
    },
    getAttrList: (element) => {
      spend();
      return defaultTreeAdapter.getAttrList(element);
    },
    onItemPush: () => {
      if (++depth > DEEPEST) throw new TookTooLong('depth');
    },
    onItemPop: () => void depth--,
  };
}

/**
 * The steps a page has, however long or short: an ordinary tag takes some ten each time it is parsed, and one of old
 * markup, its marks left open, hundreds.
 */
const PAGE_STEPS = 10_000_000;

/** Work on one page, its parsings and what is done between them, in one share. */
export const pageShare = <T>(work: () => T): Read<T> => boundedTo(PAGE_STEPS, work);

function madeOf<T>(made: Read<T>): T {
  if (made.read) return made.value;
  throw new TookTooLong(made.by);
}

/** A page's tree. Throws `TookTooLong` for one that takes too much to make. */
export const parsePage = (html: string): Tree['document'] =>
  madeOf(pageShare(() => parse<Tree>(html, { treeAdapter: counting() })));

/** The same for a piece of a page, by its length: a board has many. */
export const parsePiece = (html: string): Tree['documentFragment'] =>
  madeOf(bounded(html.length, () => parseFragment<Tree>(html, { treeAdapter: counting() })));
