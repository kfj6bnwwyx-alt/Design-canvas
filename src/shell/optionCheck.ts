// Whether a component's sheet looks as the option that was picked for it did (SPEC.md "Options of a component"): cell by
// cell, by the same comparing as *Make a component*'s (compareLooks.ts), which needs no shared page. What isn't certain
// is said to be so. A difference is told and fails nothing. Pure; optionRun.ts does the looking.

import type { MatchRead } from '../shared/makeComponent.ts';
import type { PlaceLook, Unread } from '../shared/placeLook.ts';
import { compareLooks } from './compareLooks.ts';
import { comparable } from './lookAddresses.ts';

/** What one screen has of the cells, by their names: null for one it doesn't show. */
export interface CellLooks {
  /** The canvas's own origins. */
  own: readonly string[];
  cells: ReadonlyMap<string, MatchRead | null>;
}

/** Why one was not checked, as it's told: after which. */
const REASONS = {
  notDrawn: 'The option doesn’t show #.',
  notOnSheet: 'The sheet doesn’t show #.',
  picture: 'A picture in # was written into one of the two, so it can’t be told whether it is the same.',
  built: 'Built of other elements than the option, so not all could be compared.',
  private: 'Something private is in #, which isn’t read.',
  long: 'There is too much in # to compare.',
  closed: 'A frame, a film or a drawing is in # that can’t be read.',
  preview: 'The preview of an edit is on #, which would hide how the component looks by itself.',
} as const satisfies Record<Unread | string, string>;
export type CellWhy = keyof typeof REASONS;

export interface CellsCompared {
  same: number;
  differ: { cell: string; what: string[] }[];
  unchecked: { cell: string; why: CellWhy }[];
}

/** The cell's own box is as wide as the widest beside it, and so says nothing of what is in it. */
const boxless = (look: PlaceLook): PlaceLook => ({
  ...look,
  elements: look.elements.map((el, i) => (i ? el : { ...el, box: [0, 0, 0, 0] })),
});

type Verdict = { what: string[] } | CellWhy | 'same';

function judge(option: MatchRead | null, sheet: MatchRead | null, own: readonly string[][]): Verdict {
  if (!sheet?.look) return 'notOnSheet';
  if (!option?.look) return 'notDrawn';
  // Seen in one look and not in the other, it would be told as the component's own.
  if (option.look.unread === 'preview' || sheet.look.unread === 'preview') return 'preview';
  const { a, b, untold } = comparable(
    { look: boxless(option.look), at: { page: option.page, own: own[0] } },
    { look: boxless(sheet.look), at: { page: sheet.page, own: own[1] } },
  );
  const { what, unsure } = compareLooks(a, b, 'the option');
  if (what.length) return { what };
  return unsure ?? (untold ? 'picture' : 'same');
}

/** The sheet's cells against the option's, in the order the sheet has them. */
export function compareCells(option: CellLooks, sheet: CellLooks): CellsCompared {
  const got: CellsCompared = { same: 0, differ: [], unchecked: [] };
  for (const cell of new Set([...sheet.cells.keys(), ...option.cells.keys()])) {
    const own = [[...option.own], [...sheet.own]];
    const verdict = judge(option.cells.get(cell) ?? null, sheet.cells.get(cell) ?? null, own);
    if (verdict === 'same') got.same++;
    else if (typeof verdict === 'string') got.unchecked.push({ cell, why: verdict });
    else got.differ.push({ cell, what: verdict.what });
  }
  return got;
}

export function optionHeadline({ same, differ, unchecked }: CellsCompared): string {
  if (same && !differ.length && !unchecked.length) return 'Looks like the option';
  const n = differ.length;
  const alike = same ? `${same} ${same === 1 ? 'looks' : 'look'} like the option` : '';
  const parts = [n ? `${n} ${n === 1 ? 'part differs' : 'parts differ'}` : alike];
  return [...parts, unchecked.length ? `${unchecked.length} not checked` : ''].filter(Boolean).join(', ');
}

/** How many names of cells are told before the rest are counted. */
const MOST_NAMES = 5;

const named = (cells: string[]): string =>
  cells.length <= MOST_NAMES
    ? cells.join(', ')
    : `${cells.slice(0, MOST_NAMES).join(', ')} and ${cells.length - MOST_NAMES} more`;

/** What the headline leaves out: why some were not checked, and what was compared. */
export function optionNotes({ same, differ, unchecked }: CellsCompared): string[] {
  const whys = new Map<CellWhy, string[]>();
  for (const { cell, why } of unchecked) whys.set(why, [...(whys.get(why) ?? []), cell]);
  const reasons = [...whys].map(([why, cells]) => {
    const it = cells.length === 1 ? 'it' : 'them';
    return `Not checked: ${named(cells)}. ${REASONS[why].replace('#', it)}`;
  });
  if (!same && !differ.length) return reasons;
  return [...reasons, 'Compared: what is in each example, by size, place, styles, words, pictures and links.'];
}
