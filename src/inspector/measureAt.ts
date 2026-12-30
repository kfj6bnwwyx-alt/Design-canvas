// The other instances of a component's element, measured for the check of a change to the component: the elements
// written at the same place with the same tag. Read only.

import { isSourcePlace, parseSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { openRootsIn } from './openRoots.ts';

/** At most this many are measured: each is tried on the page. */
export const MAX_MEASURED = 50;

export interface PlaceAsk {
  place: string;
  tag: string;
  /** The component's lines as they are now, for where an edit moved the element's own. */
  range?: { file: string; from: number; to: number };
}

function marked(): Element[] {
  return [document, ...openRootsIn(document)].flatMap((root) => [...root.querySelectorAll(`[${SOURCE_ATTRIBUTE}]`)]);
}

/** Those in the component's lines, where they are all written at one place: with several, which one is a guess. */
function moved(all: Element[], { file, from, to }: NonNullable<PlaceAsk['range']>): Element[] {
  const inside = all.filter((el) => {
    const at = parseSourcePlace(el.getAttribute(SOURCE_ATTRIBUTE));
    return !!at && at.file === file && at.line >= from && at.line <= to;
  });
  return new Set(inside.map((el) => el.getAttribute(SOURCE_ATTRIBUTE))).size === 1 ? inside : [];
}

export function instancesAt({ place, tag, range }: PlaceAsk, not: Element | null): Element[] {
  if (!isSourcePlace(place)) return [];
  const all = marked().filter((el) => el.localName === tag);
  const there = all.filter((el) => el.getAttribute(SOURCE_ATTRIBUTE) === place);
  const found = there.length || !range ? there : moved(all, range);
  return found.filter((el) => el !== not).slice(0, MAX_MEASURED);
}
