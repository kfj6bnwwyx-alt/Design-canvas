// The instances of a component as the page's own dev build tells them (src/shared/componentsAsked.ts), where it has a
// part that answers, put beside what the source marks say. What it answers is a page's: each part of it is checked, the
// amount is bounded, and where the two disagree the count isn't certain. Nothing is written to the page.

import { COMPONENTS_ASKED, type ComponentsDrawn } from '../shared/componentsAsked.ts';
import { isObject } from '../shared/guards.ts';
import type { InstancesAsk } from '../shared/instances.ts';
import { MAX_LOOKED, MAX_MATCHES } from '../shared/similar.ts';
import { above, findInstances, type Instances, showing } from './instances.ts';

/** How much of what one instance drew is looked at. */
const MOST_PARTS = 200;
const MOST_DEEP = 5;

export interface Told {
  /** What each drew outermost, or null: the page answers such questions, but doesn't know this one. */
  instances: Node[][] | null;
  more: boolean;
  unsure: boolean;
}

/** Each instance with all it has on the page, in the place of one element. */
export interface Counted extends Omit<Instances, 'els'> {
  els: Element[][];
  /** The page told of this component; false where it answers, but not for this one. */
  told?: boolean;
}

const isPart = (v: unknown): v is Node => v instanceof Node;

/** An answer, as far as it is one; null for anything else. */
function readAnswer(v: unknown): Told | null {
  if (v === null) return { instances: null, more: false, unsure: false };
  if (!isObject(v) || !Array.isArray(v.instances)) return null;
  const some = v.instances.slice(0, MAX_LOOKED);
  const instances: Node[][] = [];
  for (const parts of some) {
    const read: unknown[] | null = Array.isArray(parts) ? parts.slice(0, MOST_PARTS) : null;
    if (!read?.every(isPart)) return null;
    instances.push(read);
  }
  return { instances, more: v.more === true || v.instances.length > some.length, unsure: v.unsure === true };
}

/** What the page's build says of the component, or null where nothing that answers is there. */
export function toldBy({ file, name }: InstancesAsk): Told | null {
  if (!name) return null;
  let told: Told | null = null;
  let over = false;
  const answer = (drawn: ComponentsDrawn | null) => {
    if (over || told?.instances) return;
    try {
      told = readAnswer(drawn) ?? told;
    } catch {
      // A page's own getter: as no answer.
    }
  };
  document.dispatchEvent(new CustomEvent(COMPONENTS_ASKED, { detail: { file, name, answer } }));
  over = true;
  return told;
}

/** An element where it shows, or what is in one that has no box of its own (`display: contents`). */
function boxesOf(el: Element, shown: (el: Element) => boolean, deep = 0): Element[] {
  if (shown(el)) return [el];
  if (deep >= MOST_DEEP || getComputedStyle(el).display !== 'contents') return [];
  return Array.from(el.children)
    .slice(0, MOST_PARTS)
    .flatMap((child) => boxesOf(child, shown, deep + 1));
}

const isShownText = (node: Node, shown: (el: Element) => boolean): boolean =>
  node.nodeType === Node.TEXT_NODE && !!node.textContent?.trim() && !!node.parentElement && shown(node.parentElement);

/** Whether an element is, or is in, one of these. */
function isWithin(el: Element, parts: ReadonlySet<Node>): boolean {
  for (let up: Element | null = el; up; up = above(up)) if (parts.has(up)) return true;
  return false;
}

/** The instances on this page: those its build tells of, and those only the marks do; or, untold, by the marks. */
export function countInstances(ask: InstancesAsk, shown = showing): Counted {
  const marks = findInstances(ask, shown);
  const told = toldBy(ask);
  if (!told?.instances) return { ...marks, els: marks.els.map((el) => [el]), ...(told && { told: false }) };
  const parts = new Set(told.instances.flat());
  const here = told.instances.map((nodes) => nodes.filter((n) => n.isConnected && n.ownerDocument === document));
  const drawn = here.map((nodes) => nodes.flatMap((n) => (n instanceof Element ? boxesOf(n, shown) : [])));
  // One with words alone has nothing to outline or select, and is there all the same.
  const hasWords = here.some((nodes, i) => !drawn[i].length && nodes.some((n) => isShownText(n, shown)));
  const untold = marks.els.filter((el) => !isWithin(el, parts));
  const els = [...drawn.filter((own) => own.length), ...untold.map((el) => [el])];
  const isGone = here.some((nodes, i) => nodes.length < (told.instances as Node[][])[i].length);
  // What an instance drew is no longer there: none found is not none there.
  const isLost = isGone && !els.length;
  return {
    els: els.slice(0, MAX_MATCHES),
    unsure: told.unsure || isGone || untold.length > 0,
    capped: told.more || hasWords || isLost || marks.capped || els.length > MAX_MATCHES,
    marked: true,
    told: true,
  };
}
