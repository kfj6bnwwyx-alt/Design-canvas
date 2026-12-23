// When resting screens are woken to take a new snapshot (SPEC.md, "Last-seen snapshots", resting screens): the app's code
// changed after the snapshot they stand as was taken. The board hears of that from the project's files (codeChanges.ts),
// from a live screen's page loaded again by the dev server (restingScreens.ts, `staleSince`) and from the app coming back
// after being down (snapshotStore.ts). A few at a time (`planRefresh`), and never while the board is being dragged or panned, nor in a tab nobody sees.

import { type Candidate, planRefresh } from './resting.ts';

/** What says the board can take the load now. */
export interface Calm {
  /** Someone is dragging or panning. */
  moving: () => boolean;
  /** The tab is in front. */
  visible: () => boolean;
  /** The app answers: a page woken while it's down would only show its error. Taken as up when not said. */
  appUp?: () => boolean;
}

/** The resting screens to wake now to take a new snapshot. */
export function screensToRefresh(cands: Candidate[], staleSince: number | null, calm: Calm): string[] {
  if (calm.moving() || !calm.visible() || calm.appUp?.() === false) return [];
  return planRefresh(cands, staleSince);
}
