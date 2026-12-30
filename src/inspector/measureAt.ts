// The other instances of a component's element, for the check of a change to the component: the elements written at the
// same place with the same tag, and what tells them apart. Read only.

import { kindOf, sameKind } from '../shared/elementKind.ts';
import { isSourcePlace, parseSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { stableClassNames } from '../shared/stateClasses.ts';
import { openRootsIn } from './openRoots.ts';
import { parentOf } from './snapshot.ts';

/** At most this many are measured: each is tried on the page. */
export const MAX_MEASURED = 50;

export interface PlaceAsk {
  place: string;
  tag: string;
  /** The edited element's markup, for its kind. */
  html: string;
  /** The component's lines as they are now, for where an edit moved the element's own. */
  range?: { file: string; from: number; to: number };
}

export interface FoundAt {
  el: Element;
  usedIn?: string;
  own?: true;
  like?: true;
}

export interface PlaceRead {
  found: FoundAt[];
  at?: string;
  usedIn?: string;
  more?: true;
  lost?: true;
}

const placeOn = (el: Element): string | null => {
  const at = el.getAttribute(SOURCE_ATTRIBUTE);
  return isSourcePlace(at) ? at : null;
};
const fileOf = (place: string | null): string | null => parseSourcePlace(place)?.file ?? null;

function marked(): Element[] {
  return [document, ...openRootsIn(document)].flatMap((root) => [...root.querySelectorAll(`[${SOURCE_ATTRIBUTE}]`)]);
}

/** Those in the component's lines; null where they are written at several places, since which is the one is a guess. */
function moved(all: Element[], { file, from, to }: NonNullable<PlaceAsk['range']>): Element[] | null {
  const inside = all.filter((el) => {
    const at = parseSourcePlace(el.getAttribute(SOURCE_ATTRIBUTE));
    return !!at && at.file === file && at.line >= from && at.line <= to;
  });
  return new Set(inside.map(placeOn)).size > 1 ? null : inside;
}

/** The nearest element around `el` that another file wrote: where the component it is in is used, as far as marks say. */
function usedAt(el: Element, file: string | null): string | undefined {
  for (let up = parentOf(el); up; up = parentOf(up)) {
    const place = placeOn(up);
    if (place && fileOf(place) !== file) return place;
  }
  return undefined;
}

/** Of the picked element: where it is written now, if still in the component's file, and used. */
function ofPicked(el: Element | null, file: string | null): Pick<PlaceRead, 'at' | 'usedIn'> {
  const at = el && placeOn(el);
  if (!el || !at || fileOf(at) !== file) return {};
  const usedIn = usedAt(el, file);
  return { at, ...(usedIn && { usedIn }) };
}

/** The others at a place, less `not`, the one picked; `owns` are those another edit changes by itself. */
export function readAt(ask: PlaceAsk, not: Element | null, owns: readonly (Element | null)[] = []): PlaceRead {
  if (!isSourcePlace(ask.place)) return { found: [] };
  const file = fileOf(ask.place);
  const all = marked().filter((el) => el.localName === ask.tag);
  const there = all.filter((el) => el.getAttribute(SOURCE_ATTRIBUTE) === ask.place);
  const found = there.length || !ask.range ? there : moved(all, ask.range);
  if (!found) return { found: [], ...ofPicked(not, file), lost: true };
  const kind = kindOf(ask.html);
  const others = found.filter((el) => el !== not);
  return {
    found: others.slice(0, MAX_MEASURED).map((el) => {
      const usedIn = usedAt(el, file);
      const like = !!kind && sameKind(kind, { tag: el.localName, classes: classesOf(el) });
      return {
        el,
        ...(usedIn && { usedIn }),
        ...(owns.includes(el) && { own: true as const }),
        ...(like && { like: true as const }),
      };
    }),
    ...ofPicked(not, file),
    ...(others.length > MAX_MEASURED && { more: true as const }),
  };
}

const classesOf = (el: Element): string[] => stableClassNames(el.getAttribute('class') ?? '');
