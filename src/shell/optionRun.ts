// Looking at whether a component's sheet came to look like the option picked for it, once Claude's run is over
// (optionCheck.ts says what came of it): when the code has been still, the sheet's page is made to have it, and the two
// are read until they look alike or have had their time.

import { isObject, str } from '../shared/guards.ts';
import type { MatchRead, MatchRef } from '../shared/makeComponent.ts';
import { bringUpToDate, type CheckDoors, EVERY, LOOK_FOR, STILL, settled, sleep, TRIES } from './movedRun.ts';
import { type CellLooks, type CellsCompared, type CellWhy, compareCells } from './optionCheck.ts';

/** An option picked for a component, kept for the tab until what came of it is told. */
export interface Picked {
  /** `ComponentRequest.key`. */
  key: string;
  /** The component's id. */
  component: string;
  name: string;
  /** The screen that shows the option. */
  optionId: string;
  /** The sheet it was drawn of; null for one drawn of one use, which there is nothing to compare with. */
  path: string | null;
  /** The sheet's cells as it was picked. */
  names: string[];
  sentAt: number;
}

export interface OptionDoors extends CheckDoors {
  /** The screen with an id, or that shows a page; null where there is none. */
  screen: (idOrPath: string) => { id: string; device: string } | null;
  /** The origins the canvas serves the app and drafts from. */
  own: () => string[];
  /** The cells the component's sheet is to have now, or null when that can't be told. */
  names: (picked: Picked) => Promise<string[] | null>;
}

/** Why nothing could be compared, as it's told. */
export const UNCOMPARED = {
  noNames: 'the project’s code couldn’t be read as the option was picked, so which examples to compare isn’t known.',
  noSheet: 'there is no sheet of it to compare with the option.',
  noOption: 'the option is no longer on the board.',
  offBoard: 'its sheet is no longer on the board.',
  sizes: 'the option and the sheet are at different sizes on the board.',
  unheard: 'the canvas isn’t told of every change to the project’s files here.',
  deployed: 'the site shows a change once it’s deployed.',
  unchanged: 'the code hasn’t changed since the option was picked.',
  oldCode: 'the sheet’s page didn’t load the new code.',
  inUse: 'the sheet’s screen is in use, and still shows the older code.',
  silent: 'one of the two screens didn’t answer.',
  changing: 'the code went on changing.',
} as const;
export type Uncompared = keyof typeof UNCOMPARED;

export type OptionFound =
  | { is: 'uncompared'; why: Uncompared }
  /** `sheet`: the screen it was seen in. */
  | ({ is: 'compared'; sheet: string } & CellsCompared);

const uncompared = (why: Uncompared): OptionFound => ({ is: 'uncompared', why });

/** What finds a cell in its page, by its name. */
export const cellRef = (name: string): MatchRef => ({
  selector: `[data-canvas-cell="${name.replace(/["\\]/g, '\\$&')}"]`,
  at: '',
});

/** The two screens, or why they can't be compared. */
function pairOf({ optionId, path, names }: Picked, doors: OptionDoors) {
  if (path === null) return 'noSheet';
  if (!names.length) return 'noNames';
  const [option, sheet] = [doors.screen(optionId), doors.screen(path)];
  if (!option) return 'noOption';
  if (!sheet) return 'offBoard';
  return option.device === sheet.device ? { option: option.id, sheet: sheet.id } : 'sizes';
}

const looksOf = (names: string[], got: (MatchRead | null)[], own: string[]): CellLooks => ({
  own,
  cells: new Map(names.map((name, i) => [name, got[i] ?? null])),
});

/** Those that may only be so until the page has drawn the rest. */
const MAY_COME: ReadonlySet<CellWhy> = new Set(['notOnSheet', 'notDrawn', 'drawing', 'built']);

const isAlike = ({ differ, unchecked }: CellsCompared): boolean =>
  !differ.length && !unchecked.some(({ why }) => MAY_COME.has(why));

/** Read both until all is alike, twice running, or the time is up: a page draws in steps. */
async function readBoth(
  picked: Picked,
  { option, sheet }: { option: string; sheet: string },
  changedAt: number,
  doors: OptionDoors,
): Promise<CellsCompared | null> {
  const refs = picked.names.map(cellRef);
  const until = doors.now() + LOOK_FOR;
  let wasAlike = false;
  for (;;) {
    const [drawn, built] = await Promise.all([doors.read(option, refs), doors.read(sheet, refs)]);
    const got =
      drawn &&
      built &&
      compareCells(looksOf(picked.names, drawn, doors.own()), looksOf(picked.names, built, doors.own()));
    const alike = got !== null && isAlike(got);
    if ((alike && wasAlike) || doors.now() >= until || doors.lastChange() !== changedAt) return got;
    wasAlike = alike;
    await sleep(EVERY);
  }
}

/** Once, for the code as it was last changed. */
async function lookOnce(picked: Picked, changedAt: number, doors: OptionDoors): Promise<OptionFound> {
  const pair = pairOf(picked, doors);
  if (typeof pair === 'string') return uncompared(pair);
  const stale = await bringUpToDate(pair.sheet, changedAt, doors);
  if (stale) return uncompared(stale === 'inUse' || stale === 'offBoard' ? stale : 'oldCode');
  await doors.wake(pair.option);
  const got = await readBoth(picked, pair, changedAt, doors);
  if (!got) return uncompared('silent');
  // What the change gave the sheet besides, which no option was drawn of.
  const more = ((await doors.names(picked)) ?? []).filter((name) => !picked.names.includes(name));
  const unchecked = [...got.unchecked, ...more.map((cell) => ({ cell, why: 'notDrawn' as const }))];
  return { is: 'compared', sheet: pair.sheet, ...got, unchecked };
}

/** Whether the component's sheet looks as the option did, now that the run for it is over. */
export async function checkOption(picked: Picked, doors: OptionDoors): Promise<OptionFound> {
  const hears = doors.hears();
  if (hears !== 'yes') return uncompared(hears === 'deployed' ? 'deployed' : 'unheard');
  const pair = pairOf(picked, doors);
  if (typeof pair === 'string') return uncompared(pair);
  for (let left = TRIES; left > 0; left--) {
    const changedAt = await settled(picked.sentAt, doors);
    if (changedAt === null) return uncompared('unchanged');
    // Something is still writing: nothing read now would be of the code there is in the end.
    if (doors.now() - changedAt < STILL) break;
    const found = await lookOnce(picked, changedAt, doors);
    if (doors.lastChange() === changedAt) return found;
  }
  return uncompared('changing');
}

const isPicked = (v: unknown): v is Picked =>
  isObject(v) &&
  str(v.key) &&
  str(v.component) &&
  str(v.name) &&
  str(v.optionId) &&
  (v.path === null || str(v.path)) &&
  Array.isArray(v.names) &&
  v.names.every((name) => str(name)) &&
  typeof v.sentAt === 'number';

/** Those kept in the tab's storage. */
export function parsePicked(stored: string | null): Picked[] {
  try {
    const list: unknown = JSON.parse(stored ?? '[]');
    return Array.isArray(list) ? list.filter(isPicked) : [];
  } catch {
    return [];
  }
}
