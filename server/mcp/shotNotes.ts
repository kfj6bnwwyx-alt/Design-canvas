// What a screenshot's answer says besides the picture (screenshot_page): that a page ended at another address than was
// asked, which is what a page behind a login does for a logged-out visitor, and that `as_seen` shows it as the person
// sees it; and, for a saved copy, when it was taken. Plain functions.

import { draftSlug } from '../../src/shared/drafts.ts';
import { pageKey } from '../../src/shared/paths.ts';

/** The path and query of the address a picture ended at, on the app's own origin; null for another site or no address. */
export function endedPath(finalUrl: string | undefined, appOrigin: string): string | null {
  if (!finalUrl || !URL.canParse(finalUrl)) return null;
  const u = new URL(finalUrl);
  return u.origin === appOrigin ? u.pathname + u.search : u.href;
}

/** A line for the answer when the picture is of another page than the one asked for, else null. */
export function redirectNote(asked: string, ended: string | null): string | null {
  if (ended === null) return null;
  const want = pageKey(asked);
  const got = pageKey(ended);
  // `/shop?x=1` asked, `/shop?x=1` ended: the same. A trailing slash or a hash is no redirect.
  if (got === want || got.replace(/\/$/, '') === want.replace(/\/$/, '')) return null;
  return (
    `The picture is of ${ended}, not ${asked}: the page sent a logged-out visitor there (a login, say). ` +
    "To see the page as the user sees it, signed in, call again with as_seen: true, which shows the screen's last-seen " +
    "snapshot from the user's own browser; no cookie or password leaves it."
  );
}

/** What a saved copy's answer says: it is a copy, from when, and at what width if that isn't the screen's. */
export function seenNote(page: string, takenAt: number, taken: number, wanted: number): string {
  const when = new Date(takenAt).toISOString();
  const width = taken === wanted ? '' : ` It was taken at ${taken}px wide; none is kept at ${wanted}px.`;
  return `This is a saved copy of ${page} as the user's browser last showed it (taken ${when}), not the page now.${width}`;
}

/** Why there is no saved copy to picture for `page`, or null when there may be one. */
export function whyNoSavedCopy(page: string, noApp: boolean, keepsSnapshots: boolean): string | null {
  if (draftSlug(page))
    return 'A draft has no snapshot: it is a file the canvas holds, so use screenshot_page without as_seen.';
  if (noApp) return 'This canvas has no app, so it keeps no snapshots.';
  if (!keepsSnapshots)
    return "This canvas keeps no snapshots (it is in front of a deployed site, or the board doesn't keep them), so there is no saved copy.";
  return null;
}
