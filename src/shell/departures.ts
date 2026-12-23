// What each screen's page had as it went (`page-leaving`): the edited elements on it, and when. Verification reads this
// to tell an element a reload closed (a dialog, a menu) from one the change took away, where the reload was the app's
// own, not the canvas's (reloadForCheck.ts). Said as the page starts to leave, so a leave counts only once another
// page has loaded in the screen. One for the page.

import { pageLoads } from './pageLoads.ts';

const left = new Map<string, { at: number; loads: number }>();
const key = (frameId: string, elementId: string) => `${frameId} ${elementId}`;

export const departures = {
  note: (frameId: string, elementIds: readonly string[], at = Date.now()): void => {
    for (const id of elementIds) left.set(key(frameId, id), { at, loads: pageLoads.count(frameId) });
  },
  /** When a page in this screen last went with the element on it and another has loaded since, or null. */
  lastWith: (frameId: string, elementId: string): number | null => {
    const gone = left.get(key(frameId, elementId));
    return gone && pageLoads.count(frameId) > gone.loads ? gone.at : null;
  },
};
