// What a screenshot's answer says besides the picture (screenshot_page): that a page ended at another address than was
// asked, which is what a page behind a login does for a logged-out visitor, and that `as_seen` shows it as the person
// sees it; and, for a saved copy, when it was taken. Plain functions.

import { draftSlug } from '../../src/shared/drafts.ts';
import { pageKey } from '../../src/shared/paths.ts';
import { plural } from '../../src/shared/text.ts';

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
export function seenNote(
  page: string,
  takenAt: number,
  taken: number,
  wanted: number,
  seen: { fresh?: boolean; now?: number } = {},
): string {
  const when = new Date(takenAt).toISOString();
  const width = taken === wanted ? '' : ` It was taken at ${taken}px wide; none is kept at ${wanted}px.`;
  if (seen.fresh)
    return `This is a saved copy of ${page} as the user's browser showed it just now (taken ${when}).${width}`;
  const age =
    seen.now === undefined ? '' : `, ${ago(seen.now - takenAt)} ago, since no live screen could give a fresh one`;
  return `This is a saved copy of ${page} as the user's browser last showed it (taken ${when}${age}), not the page now.${width}`;
}

/** How long ago, in the words a person would use: seconds up to two minutes, then minutes, hours, days. */
function ago(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 120) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 120) return `${m} minutes`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} hours` : `${Math.round(h / 24)} days`;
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

/** What the answer says of a password's field, and one named like a secret; nothing where none has anything in it. */
export const fieldsNote = (fields: number): string | null =>
  fields
    ? `What is typed in ${plural(fields, 'field')} for a password or another secret isn’t shown: on the page ${fields === 1 ? 'it isn’t' : 'they aren’t'} empty.`
    : null;

/** What the answer says of the grey boxes on a picture; nothing where there are none. */
export const coveredNote = (covered: number): string | null =>
  covered
    ? `${plural(covered, 'part')} of the page ${covered === 1 ? 'is' : 'are'} marked private and covered in grey: ` +
      'left out on purpose, not something wrong with the page.'
    : null;
