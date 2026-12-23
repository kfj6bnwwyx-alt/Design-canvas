// Which frames a screen's snapshot shows while a newer one of the same page replaces it (SPEC.md, "Last-seen
// snapshots"). A new frame can't be picked on until its inspector is up, and a press on it or on the one it replaces
// would be lost, so the old one stays on top until the new one can be read and no press is on its way.

/** The page a snapshot's address shows, whichever version of it: what follows `?` or `#` says which version and where. */
export const snapshotPageOf = (src: string): string => src.split(/[?#]/)[0];

/** The frame on screen, and the one loading under it. */
interface Shown {
  src: string;
  /** It can be picked on: only then is it worth keeping for a newer one. */
  reading: boolean;
}

/**
 * The addresses to show, the one on screen first. A newer version of the same page loads under the one that can be
 * read, one at a time, so a page whose snapshot keeps changing still gets there; another page replaces at once.
 */
export function framesToShow(shown: Shown | null, loading: string | null, latest: string): string[] {
  if (!shown || shown.src === latest || !shown.reading) return [latest];
  if (snapshotPageOf(shown.src) !== snapshotPageOf(latest)) return [latest];
  return [shown.src, loading ?? latest];
}
