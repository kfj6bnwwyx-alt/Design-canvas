// The pictures of a `srcset`, copied beside the board: all of them, or, where they would pass the board's limits
// together, the largest that fits and no other, so the picture still shows.

import { rankOf, type SrcCandidate } from '../../src/shared/srcset.ts';
import type { AppCopier, Picture } from './appCopy.ts';

interface Found {
  candidate: SrcCandidate;
  /** The app's address for it, or null for one that stays as written. */
  url: string | null;
  picture: Picture | null;
}

async function find(candidate: SrcCandidate, app: AppCopier): Promise<Found> {
  const url = app.appFile(candidate.url);
  return { candidate, url, picture: url ? await app.picture(url) : null };
}

/** Only the best of them that the board has room for. */
function best(found: Found[], app: AppCopier): SrcCandidate[] {
  const ranked = found
    .filter((f) => f.picture)
    .sort((a, b) => rankOf(b.candidate.descriptor) - rankOf(a.candidate.descriptor));
  for (const { candidate, picture, url } of ranked) {
    if (!picture || !url || !app.fits([picture])) continue;
    const address = app.take(picture);
    if (address === null) continue;
    app.cut(new URL(url).pathname);
    return [{ ...candidate, url: address }];
  }
  return [];
}

/** The set as it should be written; the one given when there's nothing to change. */
export async function copySet(set: SrcCandidate[], app: AppCopier): Promise<SrcCandidate[]> {
  const found = await Promise.all(set.map((c) => find(c, app)));
  if (!found.some((f) => f.url)) return set;
  const pictures = found.flatMap((f) => (f.picture ? [f.picture] : []));
  if (!app.fits(pictures)) return best(found, app);
  return found.flatMap(({ candidate, url, picture }) => {
    if (!url) return [candidate];
    const address = picture && app.take(picture);
    return address ? [{ ...candidate, url: address }] : [];
  });
}
