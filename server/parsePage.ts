// A page's markup as a tree, within a budget. A parser that does as browsers do opens every `<b>` left open again in each
// `<p>` after it, so 58 KB of them make a tree of 25 million elements: 50 seconds and more, with nothing in the text to
// tell it by. So what the parser makes and looks at is counted, by the tree it writes to.

import { type DefaultTreeAdapterMap, defaultTreeAdapter, parse, parseFragment, type TreeAdapter } from 'parse5';
import { bounded, spend, TookTooLong } from './readBudget.ts';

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
      if (++depth > DEEPEST) throw new TookTooLong();
    },
    onItemPop: () => void depth--,
  };
}

function inShare<T>(html: string, read: () => T): T {
  const made = bounded(html.length, read);
  if (made.read) return made.value;
  throw new TookTooLong();
}

/** A page's tree. Throws `TookTooLong` for one that takes too much to make. */
export const parsePage = (html: string): Tree['document'] =>
  inShare(html, () => parse<Tree>(html, { treeAdapter: counting() }));

/** The same for a piece of a page. */
export const parsePiece = (html: string): Tree['documentFragment'] =>
  inShare(html, () => parseFragment<Tree>(html, { treeAdapter: counting() }));
