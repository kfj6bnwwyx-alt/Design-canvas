// The instances of a component on this page, told from the source marks its elements carry. An element is one when it's
// written in the component's lines and is the outermost of them: going up from it, a place that uses the component comes
// first. A component inside itself is told by its root's place, which is a root wherever it shows. Nothing is written to
// the page. What the page's own build tells is put beside this by toldInstances.ts.

import type { InstancesAsk } from '../shared/instances.ts';
import { MAX_LOOKED, MAX_MATCHES } from '../shared/similar.ts';
import { parseSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { openRootsIn } from './openRoots.ts';

const MAX_ROOTS = 300;
const MARKED = `[${SOURCE_ATTRIBUTE}]`;

export interface Instances {
  /** One element of each. */
  els: Element[];
  /** Some were told apart only by where they sit, so there may be more or fewer. */
  unsure: boolean;
  capped: boolean;
  /** The page has source marks at all: without them nothing can be counted. */
  marked: boolean;
}

export function showing(el: Element): boolean {
  const { width, height } = el.getBoundingClientRect();
  return width > 0 || height > 0;
}

export const above = (el: Element): Element | null => el.parentElement ?? (el.getRootNode() as ShadowRoot).host ?? null;

/** Whether an element is written in the component's lines, in a place that uses it, or neither. */
function writtenBy(ask: InstancesAsk, el: Element): 'own' | 'user' | null {
  const place = parseSourcePlace(el.getAttribute(SOURCE_ATTRIBUTE));
  if (!place) return null;
  if (place.file === ask.file) return place.line >= ask.from && place.line <= ask.to ? 'own' : 'user';
  return ask.users.includes(place.file) ? 'user' : null;
}

/** The place that uses the component an element is outermost in, null for none around it; or false when it isn't. */
function userOf(ask: InstancesAsk, el: Element): Element | null | false {
  for (let up = above(el); up; up = above(up)) {
    const by = writtenBy(ask, up);
    if (by) return by === 'user' && up;
  }
  return null;
}

/**
 * Whether roots written at different places are in one that uses the component: a heading in another component's header
 * and a button in its footer may be one instance's or two's.
 */
function apart(ask: InstancesAsk, roots: Element[]): boolean {
  const places = new Map<Element | null, string | null>();
  return roots.some((el) => {
    const user = userOf(ask, el);
    if (user === false) return false;
    const place = el.getAttribute(SOURCE_ATTRIBUTE);
    if (!places.has(user)) places.set(user, place);
    return places.get(user) !== place;
  });
}

/** The elements written in the component's lines, and whether the page has marks at all. */
function written(ask: InstancesAsk): { els: Element[]; marked: boolean; capped: boolean } {
  const els: Element[] = [];
  let marked = false;
  let left = MAX_LOOKED;
  for (const root of [document, ...openRootsIn(document, MAX_ROOTS)]) {
    for (const el of root.querySelectorAll(MARKED)) {
      if (left-- <= 0) return { els, marked, capped: true };
      marked = true;
      if (writtenBy(ask, el) === 'own') els.push(el);
    }
  }
  return { els, marked, capped: false };
}

/**
 * Side by side under one parent, roots written at different places are taken as one instance's: as many instances as
 * the place seen most often there.
 */
function together(roots: Element[]): { els: Element[]; unsure: boolean } {
  const parents = new Map<Node | null, Map<string, Element[]>>();
  for (const el of roots) {
    const parent = el.parentNode;
    const places = parents.get(parent) ?? new Map<string, Element[]>();
    parents.set(parent, places);
    const place = el.getAttribute(SOURCE_ATTRIBUTE) as string;
    places.set(place, [...(places.get(place) ?? []), el]);
  }
  const els: Element[] = [];
  let unsure = false;
  for (const places of parents.values()) {
    els.push(...[...places.values()].reduce((most, same) => (same.length > most.length ? same : most)));
    unsure ||= places.size > 1;
  }
  return { els, unsure };
}

export function findInstances(ask: InstancesAsk, shown = showing): Instances {
  const { els, marked, capped } = written(ask);
  const rootPlaces = new Set(
    els.filter((el) => userOf(ask, el) !== false).map((el) => el.getAttribute(SOURCE_ATTRIBUTE)),
  );
  const roots = els.filter((el) => rootPlaces.has(el.getAttribute(SOURCE_ATTRIBUTE)) && shown(el));
  const found = together(roots);
  return {
    els: found.els.slice(0, MAX_MATCHES),
    unsure: found.unsure || apart(ask, roots),
    capped: capped || found.els.length > MAX_MATCHES,
    marked,
  };
}
