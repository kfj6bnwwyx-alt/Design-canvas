// Checking an applied edit on the other addresses of its param route (SPEC.md, section 6): one of them can show that the
// change landed, but only the edit's own address can say that it didn't, since another record may have something else
// where its element is.

import type { EditPages } from '../model/editPages.ts';
import type { TrackedEdit } from '../model/edits.ts';
import type { Finding } from '../model/reloadForCheck.ts';
import { kindOf } from '../shared/elementKind.ts';
import type { StyleProp } from '../shared/protocol.ts';
import { pagesNamed } from './routeSay.ts';
import type { Check } from './verify.ts';

/** How long the other addresses are looked at once the edit is known to have landed, in ms: they may still be drawing. */
const GRACE = 2000;

/** What a row says of the other addresses after a check. */
export interface SiblingsSaid {
  also: string[];
  without: string[];
  still: { page: string; value: string }[];
}

/** The classes of the element an edit has replaced in the source, which its page no longer has to have. */
function replacedClasses(t: TrackedEdit): string[] {
  const classes = kindOf(t.edit.element?.html)?.classes ?? [];
  const from = new Set(t.edit.changes.flatMap((c) => c.from.split(/\s+/)));
  return classes.filter((c) => from.has(c));
}

/** What a measure of an applied edit is to be told of a screen on another address of its route. */
export function siblingAsk(t: TrackedEdit, path: string | undefined, pages: EditPages) {
  const page = t.edit.element?.page;
  if (path === undefined || page === undefined || !pages.isSibling(path, page)) return {};
  return { sibling: true as const, changed: replacedClasses(t) };
}

const showsProp = (check: Check, prop: string, found: readonly Finding[]) =>
  check.expected[prop as StyleProp] !== undefined &&
  !found.some((f) => f.frameId === check.frameId && (f.prop === undefined || f.prop === prop));

/** Whether another address shows a value the edit's own can't: the one expected of `prop`, or any where none is given. */
export const siblingShows = (checks: readonly Check[], found: readonly Finding[], prop: string, value?: string) =>
  checks.some(
    (c) =>
      c.sibling !== undefined &&
      (value === undefined || c.expected[prop as StyleProp] === value) &&
      showsProp(c, prop, found),
  );

/** Whether a change only the other addresses can show is shown by none of them. */
export const unwitnessed = (checks: readonly Check[], found: readonly Finding[]): boolean =>
  checks.some((c) => c.alone?.some((prop) => !siblingShows(checks, found, prop, c.expected[prop])));

/** Whether what's left to find out is only about the other addresses: nothing is wrong at its own, and all is shown. */
export const decided = (checks: readonly Check[], found: readonly Finding[]): boolean =>
  found.every((f) => f.sibling !== undefined) && !unwitnessed(checks, found);

/** Whether to stop looking at the other addresses: the edit has been known to have landed for `GRACE`. Ask after each look. */
export function graceOver(checks: readonly Check[], now = () => Date.now()): (found: readonly Finding[]) => boolean {
  let since: number | null = null;
  return (found) => {
    if (!decided(checks, found)) since = null;
    else since ??= now();
    return since !== null && now() - since >= GRACE;
  };
}

/** Whether a page is worth loading again for this: a value it still has, never another record's missing element. */
export const worthReload = (f: Finding): boolean => !f.hidden && (f.sibling === undefined || f.prop !== undefined);

/** What the check saw on the other addresses; null when it looked at none. An address that gave no answer isn't named. */
export function siblingsSaid(checks: readonly Check[], found: readonly Finding[]): SiblingsSaid | null {
  const said: SiblingsSaid = { also: [], without: [], still: [] };
  const pages = new Set(checks.flatMap((c) => c.sibling ?? []));
  for (const page of pages) {
    const here = found.filter((f) => f.sibling === page);
    const shown = checks.some((c) => c.sibling === page && !here.some((f) => f.frameId === c.frameId));
    const differs = here.find((f) => f.prop !== undefined && !f.hidden);
    if (differs) said.still.push({ page, value: `${differs.prop} ${differs.got || 'nothing'}` });
    else if (shown) said.also.push(page);
    else if (here.some((f) => f.missing)) said.without.push(page);
  }
  return pages.size ? said : null;
}

/** The same in words, a line for each. */
export const siblingLines = ({ also, without, still }: SiblingsSaid): string[] => [
  ...(also.length ? [`Also shows on ${pagesNamed(also, 'and')}.`] : []),
  ...(without.length ? [`Not on ${pagesNamed(without, 'or')}: no element like it there.`] : []),
  ...still.map(({ page, value }) => `${page} still shows ${value}.`),
];
