// What the tab tells about a board file the canvas can't read while it runs (a pull that left merge markers, a file
// from a newer canvas): that the next save will keep it aside, and, once one has, which file it was kept as. The
// server says so over the events stream (`board-unreadable`, `board-kept`), so every open tab hears it.

/** A file kept aside in `.canvas/`: `board.json.unreadable`, `board.json.2.unreadable`... Never a path from elsewhere. */
const KEPT = /^\.canvas\/board\.json(\.\d+)?\.unreadable$/;

export interface KeptState {
  /** The board file on disk can't be read now, and the next save will keep it aside. */
  unreadable: boolean;
  /** It is a merge left with conflict markers whose two sides are both boards, which the canvas can put together. */
  mergeable: boolean;
  /** The file a save kept aside, until dismissed. */
  kept: string | null;
  /** Files already told about and dismissed, which aren't shown again. */
  told: readonly string[];
}

export type KeptEvent =
  | { type: 'unreadable'; mergeable?: boolean }
  | { type: 'kept'; data: unknown }
  /** The project's board was saved or changed: what was said about a file that couldn't be read is out of date. */
  | { type: 'changed' }
  | { type: 'dismiss' };

export const NOTHING_KEPT: KeptState = { unreadable: false, mergeable: false, kept: null, told: [] };

/** The name of the kept file in a `board-kept` event, or null when it isn't a name inside `.canvas/`. */
export function keptName(data: unknown): string | null {
  const kept = (data as { kept?: unknown } | null)?.kept;
  return typeof kept === 'string' && KEPT.test(kept) ? kept : null;
}

export function keptNext(state: KeptState, event: KeptEvent): KeptState {
  switch (event.type) {
    case 'unreadable':
      return { ...state, unreadable: true, mergeable: event.mergeable === true };
    case 'changed':
      return state.unreadable ? { ...state, unreadable: false, mergeable: false } : state;
    case 'kept': {
      const kept = keptName(event.data);
      if (kept === null || state.told.includes(kept)) return { ...state, unreadable: false, mergeable: false };
      return { ...state, unreadable: false, mergeable: false, kept };
    }
    case 'dismiss':
      return {
        unreadable: false,
        mergeable: false,
        kept: null,
        told: state.kept === null ? state.told : [...state.told, state.kept],
      };
  }
}

/** What to say, or null for nothing. A file kept aside is the thing already done, so it comes first. */
export function keptText(state: KeptState): string | null {
  if (state.kept !== null) {
    return `The board file on disk couldn't be read, so this save kept it as ${state.kept} and put this board in its place.`;
  }
  if (canMerge(state)) {
    return "The board file on disk is a git merge with conflicts, so this tab keeps its own board. Merge both sides puts the two together, keeping the first side's value where both changed the same thing; the next save keeps that file in .canvas/ and puts this board in its place.";
  }
  if (state.unreadable) {
    return "The board file on disk can't be read, so this tab keeps its own board. The next save keeps that file in .canvas/ and puts this board in its place.";
  }
  return null;
}

/** Whether to offer *Merge both sides*: the file on disk is a merge of two boards and nothing has kept it aside yet. */
export const canMerge = (state: KeptState): boolean => state.unreadable && state.mergeable && state.kept === null;
