// What the board asks of a page about the component a selected element is in: how many of it the page has, and, for the
// page the element was picked on, where this one is used and whether it is one of a list. Read only.

import type { InstancesAsk } from '../shared/instances.ts';
import type { ReachAsk, ReachCounted, ReachPlace } from '../shared/reachCount.ts';
import { isSourcePlace, parseSourcePlace, SOURCE_ATTRIBUTE } from '../shared/sourcePlace.ts';
import { pageArrived } from './arrival.ts';
import { instanceRoot } from './instanceRoot.ts';
import { findInstances, type Instances } from './instances.ts';

const fileAt = (el: Element): string | null => parseSourcePlace(el.getAttribute(SOURCE_ATTRIBUTE))?.file ?? null;

function placeOf(el: Element, ask: InstancesAsk, found: Instances): ReachPlace {
  const root = instanceRoot(el, ask);
  const beside = found.els.filter((other) => other.parentElement === root.parentElement).length;
  // The count can miss this one: it is there all the same.
  const together = Math.max(1, beside);
  for (let up = root.parentElement; up; up = up.parentElement) {
    const mark = up.getAttribute(SOURCE_ATTRIBUTE);
    if (isSourcePlace(mark) && ask.users.includes(fileAt(up) as string)) return { usedIn: mark, together };
  }
  return { together };
}

export function countReach(
  ask: ReachAsk,
  picked: Element | null,
  find: (ask: InstancesAsk) => Instances = findInstances,
  arrived = pageArrived,
): ReachCounted {
  const found = find(ask);
  return {
    count: found.els.length,
    ...(found.unsure && { unsure: true as const }),
    capped: found.capped,
    marked: found.marked,
    settled: arrived(),
    // Only an element written in the component's file says where its instance is.
    ...(picked && fileAt(picked) === ask.file && { place: placeOf(picked, ask, found) }),
  };
}
