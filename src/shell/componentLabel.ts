// The words of the component label (SPEC.md "The component label"): whether what's selected is a component, a one-off,
// part of a layout, or something the canvas can't tell. Pure.

import type { Owner, UnknownWhy } from '../shared/components.ts';

export interface Label {
  kind: 'component' | 'repeated' | 'one-off' | 'layout' | 'unsure';
  title: string;
  note?: string;
  /** For the tooltip and a screen reader: why it can't tell, and what would help. */
  why?: string;
}

const WHY: Record<UnknownWhy, string> = {
  noSource: 'It has no classes, and its page doesn’t say where it is written.',
  stale: 'Where its page says it is written doesn’t match the file. The page may be older than the code.',
  onlyClasses: 'Its classes alone don’t say which element in the code it is.',
  several: 'More than one place in the code could give it its classes.',
  notFound: 'It isn’t in one place the canvas can read. It may come from a package, or be worked out in code.',
  incomplete: 'Not all of the project’s code could be read.',
  mayBePage: 'What it is written in may be a page or a part of one.',
  layout: 'It goes around pages, so a change here shows on each page inside it.',
  notExported: 'It is in a part that its file keeps to itself.',
};
const NO_ANSWER = 'The canvas couldn’t be asked. Select it again to try once more.';

/** What a page that says where its elements are written would settle. */
const MARKS_HELP: UnknownWhy[] = ['noSource', 'onlyClasses', 'several', 'notFound'];
const HELP = 'The source mapping plugin (visual-canvas/vite) would let the page say.';

const usedIn = (files: number): string =>
  files === 0 ? 'No uses found' : `Used in ${files} ${files === 1 ? 'file' : 'files'}`;

/**
 * How many others are like the element: what Show similar found on the board once it has counted (each page once), else
 * what the element's own page counted. Both count the element itself, which is taken off.
 */
export const alikeOf = (onPage: number, reach: number | null): number => Math.max((reach ?? onPage) - 1, 0);

/** Why it can't be told, and what would help where the project could have it (`couldMark`). */
function whyOf(owner: Owner | null, couldMark: boolean): string | undefined {
  if (!owner) return NO_ANSWER;
  if (owner.kind !== 'unknown') return undefined;
  return couldMark && MARKS_HELP.includes(owner.why) ? `${WHY[owner.why]} ${HELP}` : WHY[owner.why];
}

/** What to say of an element: `owner` is null when the server couldn't be asked. */
export function labelFor(owner: Owner | null, alike: number, couldMark: boolean): Label {
  if (owner?.kind === 'component') {
    return { kind: 'component', title: `Component: ${owner.name}`, note: usedIn(owner.uses) };
  }
  const why = whyOf(owner, couldMark);
  const said = why === undefined ? {} : { why };
  if (alike > 0) return { kind: 'repeated', title: 'Looks repeated', note: `${alike} alike`, ...said };
  if (owner?.kind === 'page') return { kind: 'one-off', title: 'One-off' };
  const isLayout = owner?.kind === 'unknown' && owner.why === 'layout';
  return isLayout ? { kind: 'layout', title: 'Layout', ...said } : { kind: 'unsure', title: 'Not sure', ...said };
}
