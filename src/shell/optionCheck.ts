// Whether a component's sheet looks as the option that was picked for it did (SPEC.md "Options of a component"): cell by
// cell, by the same comparing as *Make a component*'s (compareLooks.ts), which needs no shared page. What isn't certain
// is said to be so. A difference is told and fails nothing. Pure; optionRun.ts does the looking.

import type { MatchRead } from '../shared/makeComponent.ts';
import { LOOK_PROPS, type PlaceLook, type Unread } from '../shared/placeLook.ts';
import { compareLooks, strongerNote } from './compareLooks.ts';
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
  twice: 'More than one example of that name is there, so which is which isn’t known.',
  drawing: 'It was still being drawn when the time to look was up.',
  nothing: 'Nothing is drawn in #, in the option or now, so there is nothing to compare.',
  font: 'A font the option uses didn’t load in it, so its letters, sizes and places weren’t compared.',
  picture: 'A picture in # was written into the page, so it can’t be told whether it is the same.',
  longPicture: 'A picture in # has too long an address to compare to its end.',
  link: 'A link in # has too long an address to compare to its end.',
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
  /** Those compared without their sizes and places, a font being missing; absent where there are none. */
  sizeless?: string[];
  /** Some have a colour that a wide-gamut screen shows stronger on one side; absent where none has. */
  stronger?: true;
}

/** The cell's own box is as wide as the widest beside it, and so says nothing of what is in it. */
const boxless = (look: PlaceLook): PlaceLook => ({
  ...look,
  elements: look.elements.map((el, i) => (i ? el : { ...el, box: [0, 0, 0, 0] })),
});

/** Whether nothing of a cell shows: no words, no picture, and nothing that takes room. What can't be read may show. */
const isBare = ({ elements, words, pictures, sets, unread }: PlaceLook): boolean =>
  !unread && !words && !pictures.length && !sets?.length && elements.slice(1).every(({ box }) => !box[2] || !box[3]);

const OF_LETTERS = new Set<string>(['font-family', 'font-weight', 'font-style', 'font-variant', 'line-height']);

/**
 * Without what hangs on the font its words are in: its name, and all sizes and places, which the letters give. Those
 * of `sized` stand in for its own, which how round a corner is goes by.
 */
const fontless = (look: PlaceLook, sized: PlaceLook): PlaceLook => ({
  ...look,
  styles: look.styles.map((values) => values.map((value, i) => (OF_LETTERS.has(LOOK_PROPS[i]) ? '' : value))),
  elements: look.elements.map((el, i) => ({ ...el, box: sized.elements[i]?.box ?? el.box })),
});

type Verdict = { what: string[] } | CellWhy | 'same';
/** `stronger` as `Compared`'s. */
type Judged = { is: Verdict; stronger?: boolean };

/** Why the two say nothing of each other, or null. */
function whyNot(option: MatchRead, sheet: MatchRead): CellWhy | null {
  if (option.twice || sheet.twice) return 'twice';
  if (option.drawing || sheet.drawing) return 'drawing';
  // Seen in one look and not in the other, it would be told as the component's own.
  return option.look?.unread === 'preview' || sheet.look?.unread === 'preview' ? 'preview' : null;
}

/** What there is to say where one draws nothing or both do; null where both draw something. */
function ofBare(option: PlaceLook, sheet: PlaceLook): Verdict | null {
  const [was, is] = [isBare(option), isBare(sheet)];
  if (was && is) return 'nothing';
  if (is) return option.unread ? null : { what: ['shows nothing, where the option had something'] };
  return was && !sheet.unread ? { what: ['shows something, where the option had nothing'] } : null;
}

/** Whether either is drawn without a font of its own, so that its sizes say nothing. */
const isSizeless = (...reads: (MatchRead | null)[]): boolean => reads.some((read) => !!read?.look?.fonts?.length);

function judge(option: MatchRead | null, sheet: MatchRead | null, own: readonly string[][]): Judged {
  if (!sheet?.look) return { is: 'notOnSheet' };
  if (!option?.look) return { is: 'notDrawn' };
  const said = whyNot(option, sheet) ?? ofBare(option.look, sheet.look);
  if (said) return { is: said };
  const { a, b, untold } = comparable(
    { look: boxless(option.look), at: { page: option.page, own: own[0] } },
    { look: boxless(sheet.look), at: { page: sheet.page, own: own[1] } },
  );
  const noFont = isSizeless(option, sheet);
  const { what, unsure, stronger } = noFont
    ? compareLooks(fontless(a, b), fontless(b, b), 'the option')
    : compareLooks(a, b, 'the option');
  const is = what.length ? { what } : (unsure ?? (noFont ? 'font' : null) ?? untold ?? 'same');
  return { is, stronger };
}

/** The sheet's cells against the option's, in the order the sheet has them. */
export function compareCells(option: CellLooks, sheet: CellLooks): CellsCompared {
  const got: CellsCompared = { same: 0, differ: [], unchecked: [] };
  const sizeless: string[] = [];
  for (const cell of new Set([...sheet.cells.keys(), ...option.cells.keys()])) {
    const own = [[...option.own], [...sheet.own]];
    const [drawn, built] = [option.cells.get(cell) ?? null, sheet.cells.get(cell) ?? null];
    const { is: verdict, stronger } = judge(drawn, built, own);
    if (stronger) got.stronger = true;
    const isCompared = typeof verdict !== 'string' || verdict === 'font';
    if (isCompared && isSizeless(drawn, built)) sizeless.push(cell);
    if (verdict === 'same') got.same++;
    else if (typeof verdict === 'string') got.unchecked.push({ cell, why: verdict });
    else got.differ.push({ cell, what: verdict.what });
  }
  return sizeless.length ? { ...got, sizeless } : got;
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

/** What was compared of those that were, and of which it was less, a font being missing. */
function comparedBy({ same, differ, sizeless = [] }: CellsCompared): string {
  const without = differ.map(({ cell }) => cell).filter((cell) => sizeless.includes(cell));
  const all = 'Compared: what is in each example, by';
  const rest = 'styles, words, pictures and links.';
  const leftOut = 'izes and places were left out, since a font is missing.';
  if (!without.length) return `${all} size, place, ${rest}`;
  if (without.length === same + differ.length) return `${all} ${rest} S${leftOut}`;
  return `${all} size, place, ${rest} Of ${named(without)}, s${leftOut}`;
}

/** What the headline leaves out: why some were not checked, and what was compared. */
export function optionNotes(got: CellsCompared): string[] {
  const { same, differ, unchecked } = got;
  const whys = new Map<CellWhy, string[]>();
  for (const { cell, why } of unchecked) whys.set(why, [...(whys.get(why) ?? []), cell]);
  const reasons = [...whys].map(([why, cells]) => {
    const it = cells.length === 1 ? 'it' : 'them';
    return `Not checked: ${named(cells)}. ${REASONS[why].replace('#', it)}`;
  });
  if (got.stronger) reasons.push(strongerNote('in the option or in the component'));
  if (!same && !differ.length) return reasons;
  return [...reasons, comparedBy(got)];
}
