// Whether a rule's selector reaches an element, and at what weight: from the element's own tree, from the root the
// element hosts (`:host`), or from a root it is slotted into (`::slotted`).

import { type HostPart, reachesAcross, readHost, readSlotted } from './shadowSelectors.ts';
import { compareWeight, matchedWeight, specificity, splitList, type Weight } from './specificity.ts';

/** Which tree a sheet is in, as seen from the element. */
export type From = 'own' | 'host' | 'slot';

export interface Reach {
  weight: Weight;
  /** The selector as it reads for the element, for naming the class that set a value; none from another tree. */
  selector?: string;
}

function matches(el: Element, selector: string): boolean {
  try {
    return el.matches(selector);
  } catch {
    // A selector this browser can't read, or one a script made odd: it matches nothing.
    return false;
  }
}

const hostOf = (el: Element): Element | null => {
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
};

/** `:host > x y` would need each step followed up to the root: only one compound is read after `>`. */
const oneCompound = (selector: string): boolean => !/[\s>+~]/.test(selector.replace(/\([^)]*\)/g, ''));

/** Whether an element inside a root is what a `:host …` selector goes on to name. */
function within(el: Element, part: HostPart): boolean {
  const host = hostOf(el);
  if (!host || !part.rest || !matches(host, part.host) || !matches(el, part.rest)) return false;
  return !part.child || (el.parentNode === el.getRootNode() && oneCompound(part.rest));
}

/** Rules from outside the element's own tree lose to every rule around it, whatever they weigh among themselves. */
const outer = (part: string): Reach => {
  const [, classes, types] = specificity(part);
  return { weight: [-1, classes, types] };
};

function fromHost(el: Element, part: string): Reach | null {
  const host = readHost(part);
  return host && !host.rest && matches(el, host.host) ? outer(part) : null;
}

/** Whether the slot is what the selector says it is, seen from inside its root. */
function slotMatches(slot: Element, selector: string): boolean {
  const host = readHost(selector);
  return host ? within(slot, host) : matches(slot, selector);
}

function fromSlot(el: Element, part: string, slot: Element): Reach | null {
  const slotted = readSlotted(part);
  return slotted && slotMatches(slot, slotted.slot) && matches(el, slotted.arg) ? outer(part) : null;
}

/** A selector of the element's own tree that starts at the host of its root. */
function fromHostInside(el: Element, part: string): Reach | null {
  const host = readHost(part);
  if (host) return within(el, host) ? { weight: specificity(part), selector: host.rest } : null;
  return matches(el, part) ? { weight: specificity(part), selector: part } : null;
}

const strongest = (all: (Reach | null)[]): Reach | null =>
  all.reduce<Reach | null>((top, r) => (r && (!top || compareWeight(r.weight, top.weight) > 0) ? r : top), null);

/** How a rule with this selector reaches the element from a sheet of the tree `from`; null when it doesn't. */
export function reach(el: Element, selector: string, from: From, slot?: Element): Reach | null {
  if (from === 'own' && !reachesAcross(selector)) {
    return matches(el, selector) ? { weight: matchedWeight(el, selector), selector } : null;
  }
  const one = (part: string) => {
    if (from === 'host') return fromHost(el, part);
    if (from === 'slot') return slot ? fromSlot(el, part, slot) : null;
    return fromHostInside(el, part);
  };
  return strongest(splitList(selector).map(one));
}
