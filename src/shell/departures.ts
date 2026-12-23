// What each screen's page had as it went (`page-leaving`): the edited elements on it, and when. Verification reads this
// to tell an element a reload closed (a dialog, a menu) from one the change took away, where the reload was the app's
// own, not the canvas's (reloadForCheck.ts). Said as the page starts to leave, so a leave counts only once another
// page has loaded in the screen. Kept for the browser tab's session, so a canvas tab that is reloaded before the check
// still knows. One for the page.

import { str } from '../shared/guards.ts';
import { pageLoads } from './pageLoads.ts';

export const DEPARTURES_KEY = 'canvas:departures';
const MAX_KEPT = 200;

type Kept = Pick<Storage, 'getItem' | 'setItem'>;

/** Entries from before this tab loaded count any page it has heard since, so their count starts at none. */
export function readDepartures(stored: string | null | undefined): [string, { at: number; loads: number }][] {
  try {
    const list: unknown = JSON.parse(stored ?? '[]');
    if (!Array.isArray(list)) return [];
    return list.flatMap((e) =>
      Array.isArray(e) && str(e[0], 520) && typeof e[1] === 'number' ? [[e[0], { at: e[1], loads: 0 }]] : [],
    );
  } catch {
    return [];
  }
}

export function keptDepartures(storage: () => Kept | undefined) {
  let left: Map<string, { at: number; loads: number }> | null = null;
  const all = () => {
    left ??= new Map(readDepartures(storage()?.getItem(DEPARTURES_KEY)));
    return left;
  };
  const key = (frameId: string, elementId: string) => `${frameId} ${elementId}`;
  const save = () => {
    const list = [...all()].slice(-MAX_KEPT).map(([k, v]) => [k, v.at]);
    try {
      storage()?.setItem(DEPARTURES_KEY, JSON.stringify(list));
    } catch {
      // Full or refused: it is kept for this load of the tab only.
    }
  };
  return {
    note: (frameId: string, elementIds: readonly string[], at = Date.now()): void => {
      for (const id of elementIds) all().set(key(frameId, id), { at, loads: pageLoads.count(frameId) });
      save();
    },
    /** When a page in this screen last went with the element on it and another has loaded since, or null. */
    lastWith: (frameId: string, elementId: string): number | null => {
      const gone = all().get(key(frameId, elementId));
      return gone && pageLoads.count(frameId) > gone.loads ? gone.at : null;
    },
  };
}

export const departures = keptDepartures(() => globalThis.sessionStorage);
