// The likely matches for an element that can't be found again (anchors.ts), for a person to pick from. Nothing here
// decides: an anchor resolves only when it is certain, and these are what was left over when it wasn't.

import { type AnchorRef, normalizeText, rootFor, textOf } from './anchors.ts';
import { resolveSelector } from './snapshot.ts';

export const MAX_CANDIDATES = 3;
const MAX_LOOKED = 3000;

interface Likeness {
  classes: Set<string>;
  words: Set<string>;
  /** What the selector still finds, though its text is no longer the one recorded. */
  there: Element | null;
}

const wordsOf = (text: string) => new Set(normalizeText(text).toLowerCase().split(' ').filter(Boolean));

/** The share of two sets' members that are in both, 0 to 1. */
function shared(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  const both = [...a].filter((x) => b.has(x)).length;
  return both / (a.size + b.size - both);
}

function scoreOf(el: Element, like: Likeness): number {
  const classes = new Set(el.getAttribute('class')?.split(/\s+/).filter(Boolean));
  return 3 * shared(like.words, wordsOf(textOf(el))) + 2 * shared(like.classes, classes) + (el === like.there ? 2 : 0);
}

/** The tag the element had: from its outerHTML, else from the last part of its selector. */
function tagOf(a: AnchorRef): string | undefined {
  const last = a.selector
    .split(' >>> ')
    .pop()
    ?.split(/[\s>]+/)
    .pop();
  return /^<([\w-]+)/.exec(a.html ?? '')?.[1] ?? /^[A-Za-z][\w-]*/.exec(last ?? '')?.[0];
}

/**
 * Up to three elements of the same tag, the likeliest first: by the words and classes they share with what was
 * recorded, and by sitting where the selector points. One that shares none of these isn't offered.
 */
export function candidatesFor(a: AnchorRef): Element[] {
  const tag = tagOf(a);
  const root = rootFor(a.selector);
  if (!tag || !root) return [];
  const classes = /^<[^>]*\sclass="([^"]*)"/.exec(a.html ?? '')?.[1] ?? '';
  const like: Likeness = {
    classes: new Set(classes.split(/\s+/).filter(Boolean)),
    words: wordsOf(a.text ?? ''),
    there: resolveSelector(a.selector),
  };
  return Array.from(root.querySelectorAll(tag))
    .slice(0, MAX_LOOKED)
    .map((el) => ({ el, score: scoreOf(el, like) }))
    .filter((c) => c.score > 0)
    .sort((x, y) => y.score - x.score)
    .slice(0, MAX_CANDIDATES)
    .map((c) => c.el);
}
