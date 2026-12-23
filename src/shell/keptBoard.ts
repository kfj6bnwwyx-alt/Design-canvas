// What the tab tells about a board file the canvas can't read while it runs (a pull that left merge markers, a file
// from a newer canvas): that the next save will keep it aside, and, once one has, which file it was kept as. The
// server says so over the events stream (`board-unreadable`, `board-kept`, `board-readable`), so every open tab hears it.

/** A file kept aside in `.canvas/`: `board.json.unreadable`, `board.json.2.unreadable`... Never a path from elsewhere. */
const KEPT = /^\.canvas\/board\.json(\.\d+)?\.unreadable$/;

export interface KeptState {
  /** The board file on disk can't be read now, and the next save will keep it aside. */
  unreadable: boolean;
  /** It is a merge left with conflict markers whose two sides are both boards, which the canvas can put together. */
  mergeable: boolean;
  /** The names on a marked file's two sides, the top one (which a merge keeps) first. */
  sides: readonly [string, string];
  /** The file is a board of a newer version of the canvas. */
  newer: boolean;
  /** A file warned about can be read again. */
  again: boolean;
  /** The file a save kept aside, until dismissed. */
  kept: string | null;
  /** Files already told about and dismissed, which aren't shown again. */
  told: readonly string[];
}

export type KeptEvent =
  | { type: 'unreadable'; mergeable?: boolean; sides?: unknown; newer?: boolean }
  | { type: 'readable' }
  | { type: 'kept'; data: unknown }
  /** The project's board was saved or changed: what was said about a file that couldn't be read is out of date. */
  | { type: 'changed' }
  | { type: 'dismiss' };

const NO_SIDES = ['', ''] as const;
/** No warning: what every event that ends one goes back to. */
const QUIET = { unreadable: false, mergeable: false, sides: NO_SIDES, newer: false, again: false };

export const NOTHING_KEPT: KeptState = { ...QUIET, kept: null, told: [] };

/** The name of the kept file in a `board-kept` event, or null when it isn't a name inside `.canvas/`. */
export function keptName(data: unknown): string | null {
  const kept = (data as { kept?: unknown } | null)?.kept;
  return typeof kept === 'string' && KEPT.test(kept) ? kept : null;
}

/** The two side names in an event, or blanks for anything that isn't two strings. */
function sideNames(sides: unknown): readonly [string, string] {
  if (!Array.isArray(sides) || !sides.every((s) => typeof s === 'string')) return NO_SIDES;
  return [String(sides[0] ?? '').slice(0, 60), String(sides[1] ?? '').slice(0, 60)];
}

function keptAside(state: KeptState, data: unknown): KeptState {
  const kept = keptName(data);
  if (kept === null || state.told.includes(kept)) return { ...state, ...QUIET };
  return { ...state, ...QUIET, kept, newer: (data as { newer?: unknown }).newer === true };
}

export function keptNext(state: KeptState, event: KeptEvent): KeptState {
  switch (event.type) {
    case 'unreadable':
      return {
        ...state,
        ...QUIET,
        unreadable: true,
        mergeable: event.mergeable === true,
        sides: sideNames(event.sides),
        newer: event.newer === true,
      };
    case 'readable':
      return state.unreadable ? { ...state, ...QUIET, again: true } : state;
    case 'changed':
      return state.unreadable ? { ...state, ...QUIET } : state;
    case 'kept':
      return keptAside(state, event.data);
    case 'dismiss':
      return { ...NOTHING_KEPT, told: state.kept === null ? state.told : [...state.told, state.kept] };
  }
}

/** Which side a merge keeps where the two clash, by the names on the markers: what HEAD is depends on the git command. */
function winner([kept, other]: readonly [string, string]): string {
  if (!kept) return 'keeps the top side of the file';
  const whose = kept === 'HEAD' ? ' (yours in a merge, the branch you are rebasing onto in a rebase)' : '';
  const not = other ? `, not "${other}"` : '';
  return `keeps the side marked "${kept}", the top one in the file${whose}${not}`;
}

const NEWER = 'The board file on disk is from a newer version of the canvas';

/** What to say of a newer canvas's board: the way to get it back, which keeping it aside alone doesn't say. */
function newerText(kept: string | null): string {
  return kept === null
    ? `${NEWER}, so this tab keeps its own board. The next save keeps that file in .canvas/ and puts this board in its place. Update the canvas to open it.`
    : `${NEWER}, so this save kept it as ${kept} and put this board in its place. Update the canvas to get it back: then stop it, rename ${kept} to board.json and start it again.`;
}

/** What to say, or null for nothing. A file kept aside is the thing already done, so it comes first. */
export function keptText(state: KeptState): string | null {
  if (state.newer && (state.unreadable || state.kept !== null)) return newerText(state.kept);
  if (state.kept !== null) {
    return `The board file on disk couldn't be read, so this save kept it as ${state.kept} and put this board in its place.`;
  }
  if (canMerge(state)) {
    return `The board file on disk is a git merge with conflicts, so this tab keeps its own board. Merge both sides puts the two together: where both changed the same thing, it ${winner(state.sides)}. The next save keeps that file in .canvas/ and puts this board in its place.`;
  }
  if (state.unreadable) {
    return "The board file on disk can't be read, so this tab keeps its own board. The next save keeps that file in .canvas/ and puts this board in its place.";
  }
  return state.again ? 'The board file on disk reads again.' : null;
}

/** Whether to offer *Merge both sides*: the file on disk is a merge of two boards and nothing has kept it aside yet. */
export const canMerge = (state: KeptState): boolean => state.unreadable && state.mergeable && state.kept === null;
