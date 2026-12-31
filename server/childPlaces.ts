// Where an element stands among those beside it (`:nth-child(3)`, `:last-of-type`), for the project's private selectors
// (privateSelect.ts). css-select goes over the whole list again for each element of it, so a plain place in a list of
// 9,000 cost as much as a selector nobody should write; here each list is gone over once.

import type { DefaultTreeAdapterMap } from 'parse5';

type Node = DefaultTreeAdapterMap['node'];
type Element = DefaultTreeAdapterMap['element'];

/** Counted from 1: from the start and the end, among all and among those of its tag. */
interface Place {
  first: number;
  last: number;
  firstOfType: number;
  lastOfType: number;
  before: Element | null;
}

const isElement = (node: Node): node is Element => 'attrs' in node;

function placesIn(elements: Element[]): Map<Element, Place> {
  const places = new Map<Element, Place>();
  const seen = new Map<string, number>();
  elements.forEach((el, i) => {
    const firstOfType = (seen.get(el.tagName) ?? 0) + 1;
    seen.set(el.tagName, firstOfType);
    places.set(el, {
      first: i + 1,
      last: elements.length - i,
      firstOfType,
      lastOfType: 0,
      before: elements[i - 1] ?? null,
    });
  });
  for (const [el, place] of places) place.lastOfType = (seen.get(el.tagName) ?? 0) - place.firstOfType + 1;
  return places;
}

/** `2n+1`, `odd` or `3` as CSS writes it: every `every`th from `from`. Null for anything else. */
export function readNth(text: string): { every: number; from: number } | null {
  const rule = text.trim().toLowerCase();
  if (rule === 'odd') return { every: 2, from: 1 };
  if (rule === 'even') return { every: 2, from: 0 };
  if (/^[+-]?\d+$/.test(rule)) return { every: 0, from: Number(rule) };
  const [, times, sign, from] = /^([+-]?\d*)n(?:\s*([+-])\s*(\d+))?$/.exec(rule) ?? [];
  if (times === undefined) return null;
  return { every: Number(/\d/.test(times) ? times : `${times}1`), from: Number(`${sign ?? ''}${from ?? 0}`) };
}

function isNth(at: number, text: string): boolean {
  const rule = readNth(text);
  if (!rule) return false;
  const past = at - rule.from;
  return rule.every === 0 ? past === 0 : past % rule.every === 0 && past / rule.every >= 0;
}

/** The places of one page's elements. `childrenOf` is what a parent has as a browser sees it, `take` is told the steps. */
export function childPlaces(childrenOf: (node: Node) => Node[], take: (steps: number) => void) {
  const lists = new Map<Node, Map<Element, Place>>();
  const listOf = (parent: Node): Map<Element, Place> => {
    const known = lists.get(parent);
    if (known) return known;
    const children = childrenOf(parent);
    take(children.length);
    const made = placesIn(children.filter(isElement));
    lists.set(parent, made);
    return made;
  };
  /** None for a template that is an open shadow root: a browser has no such child. */
  const placeOf = (el: Element): Place | undefined => {
    take(1);
    return el.parentNode ? listOf(el.parentNode).get(el) : undefined;
  };
  const nth = (which: 'first' | 'last' | 'firstOfType' | 'lastOfType') => (el: Element, rule?: string | null) => {
    const place = placeOf(el);
    return !!place && isNth(place[which], rule ?? '');
  };
  const holds = (test: (place: Place) => boolean) => (el: Element) => {
    const place = placeOf(el);
    return !!place && test(place);
  };
  return {
    before: (el: Element): Element | null => placeOf(el)?.before ?? null,
    /** What css-select is to ask in place of its own. */
    pseudos: {
      'nth-child': nth('first'),
      'nth-last-child': nth('last'),
      'nth-of-type': nth('firstOfType'),
      'nth-last-of-type': nth('lastOfType'),
      'first-child': holds((p) => p.first === 1),
      'last-child': holds((p) => p.last === 1),
      'only-child': holds((p) => p.first === 1 && p.last === 1),
      'first-of-type': holds((p) => p.firstOfType === 1),
      'last-of-type': holds((p) => p.lastOfType === 1),
      'only-of-type': holds((p) => p.firstOfType === 1 && p.lastOfType === 1),
    },
  };
}
