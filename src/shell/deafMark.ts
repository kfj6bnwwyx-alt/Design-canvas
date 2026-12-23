// When a screen's name bar says its page isn't answering (DeafMark.tsx). A page that hasn't answered is often just not
// there to answer, and then something else already says why: it is resting, or the app is down and the screen shows
// its last-seen snapshot, or the app is down with nothing to show (the notice over the board). Only a page the app
// served that then said nothing is the screen's own trouble.

export interface DeafFacts {
  /** `frameHearing.isDeaf`: its last load gave up waiting for an inspector, and none has answered since. */
  deaf: boolean;
  /** The board hears the screen's inspector now. */
  connected: boolean;
  /** It stands as its last-seen snapshot to save work (restingScreens.ts). */
  resting: boolean;
  /** Its snapshot is drawn over its page. */
  snapshotShown: boolean;
  /** The app answers (false while it is down; null before it is known). */
  appUp: boolean | null;
}

export function saysDeaf(f: DeafFacts): boolean {
  return f.deaf && !f.connected && !f.resting && !f.snapshotShown && f.appUp !== false;
}

/** What the mark says, in words for the person. */
export const DEAF_TEXT = 'Page not answering';

export const USE_TITLE =
  'Send clicks and the wheel to this page until it loads again. The canvas can’t see them, so nothing can be selected or commented on, and a scroll over it doesn’t pan the board.';

export const DEAF_TITLE =
  'This screen’s page loaded but the canvas can’t reach it, so you can’t select or comment on what’s in it. It may not be a web page, or a script in it may have stopped. Reload loads it again.';
