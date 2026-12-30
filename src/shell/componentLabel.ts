// The words of the component label (SPEC.md "The component label"): whether what's selected is a component, a one-off,
// or something the canvas can't tell. Pure.

import type { Owner, UnknownWhy } from '../shared/components.ts';

export interface Label {
  kind: 'component' | 'repeated' | 'one-off' | 'unsure';
  title: string;
  note?: string;
  /** For the tooltip: why it can't tell, and what would help. */
  why?: string;
}

const PLUGIN = 'the source mapping plugin (visual-canvas/vite)';

const WHY: Record<UnknownWhy, string> = {
  noSource: `It has no classes and the page doesn’t say where it is written. With ${PLUGIN} the page would say.`,
  several: `Its classes are written in more than one place, or given by a condition. With ${PLUGIN} the page would say which.`,
  incomplete: `Not all of the source could be searched. With ${PLUGIN} no search is needed.`,
  notFound: `It isn’t written in one place the canvas can see: it may come from a package, or its classes may be worked out in code. With ${PLUGIN} the canvas can tell more.`,
};

const usedIn = (files: number): string =>
  files === 0 ? 'No uses found' : `Used in ${files} ${files === 1 ? 'file' : 'files'}`;

/**
 * How many others are like the element: what Show similar found on the board once it has counted (each page once), else
 * what the element's own page counted. Both count the element itself, which is taken off.
 */
export const alikeOf = (onPage: number, reach: number | null): number => Math.max((reach ?? onPage) - 1, 0);

export function labelFor(owner: Owner | null, alike: number): Label | null {
  if (!owner) return null;
  if (owner.kind === 'component') {
    return { kind: 'component', title: `Component: ${owner.name}`, note: usedIn(owner.uses) };
  }
  const why = owner.kind === 'unknown' ? { why: WHY[owner.why] } : {};
  if (alike > 0) return { kind: 'repeated', title: 'Looks repeated', note: `${alike} alike`, ...why };
  return owner.kind === 'page' ? { kind: 'one-off', title: 'One-off' } : { kind: 'unsure', title: 'Not sure', ...why };
}
