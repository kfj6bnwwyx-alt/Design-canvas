// Noticing a document renamed on disk by an editor or a shell, so its card can follow. It is only said when it is
// certain: of the files looked at, exactly one has gone and exactly one has appeared, close in time, with the same
// content. Anything less (two gone, a copy, a new file with other text) is not a rename and changes nothing.

/** A document's name and a digest of what it says. */
export interface Seen {
  slug: string;
  hash: string;
}

/** How long a file that has gone waits for its new name to appear: a rename is one step, an editor's a few. */
export const RENAME_WINDOW_MS = 3000;

export interface Renamed {
  from: string;
  to: string;
}

/** Remembers what was last seen, and says when the next look shows one file renamed. */
export class RenameFinder {
  private known: Map<string, string> | null = null;
  private vanished = new Map<string, { hash: string; at: number }>();

  /** Look at the documents there are at `now` (milliseconds). The rename those show, if it is certain. */
  look(seen: Seen[], now: number): Renamed | null {
    const before = this.known;
    this.known = new Map(seen.map((s) => [s.slug, s.hash]));
    if (!before) return null;
    for (const [slug, hash] of before) if (!this.known.has(slug)) this.vanished.set(slug, { hash, at: now });
    for (const [slug, gone] of this.vanished) {
      if (this.known.has(slug) || now - gone.at > RENAME_WINDOW_MS) this.vanished.delete(slug);
    }
    const added = seen.filter((s) => !before.has(s.slug));
    if (added.length !== 1 || this.vanished.size !== 1) return null;
    const [[from, gone]] = [...this.vanished];
    if (gone.hash !== added[0].hash) return null;
    this.vanished.clear();
    return { from, to: added[0].slug };
  }
}
