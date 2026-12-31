// Noticing a document renamed on disk by an editor or a shell, so its card can follow. It is only said when it is
// certain: exactly one file has appeared, and exactly one went with it, or shortly before it, with the same content.
// Anything less (two gone at once, a copy, a new file with other text) is not a rename and changes nothing. A file that
// went earlier is no part of a rename whose two halves are seen together.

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
    const went = [...before].filter(([slug]) => !this.known?.has(slug)).map(([slug, hash]) => ({ slug, hash }));
    this.remember(went, now);
    const added = seen.filter((s) => !before.has(s.slug));
    if (added.length !== 1) return null;
    const from = went.length ? onlyOne(went) : onlyOne(this.earlier(added[0].hash));
    if (from?.hash !== added[0].hash) return null;
    this.vanished.delete(from.slug);
    return { from: from.slug, to: added[0].slug };
  }

  /** Keep what has just gone, and forget what came back or went too long ago. */
  private remember(went: Seen[], now: number) {
    for (const { slug, hash } of went) this.vanished.set(slug, { hash, at: now });
    for (const [slug, gone] of this.vanished) {
      if (this.known?.has(slug) || now - gone.at > RENAME_WINDOW_MS) this.vanished.delete(slug);
    }
  }

  /** The files that went a moment ago and said this. */
  private earlier(hash: string): Seen[] {
    return [...this.vanished].filter(([, gone]) => gone.hash === hash).map(([slug]) => ({ slug, hash }));
  }
}

const onlyOne = (files: Seen[]): Seen | undefined => (files.length === 1 ? files[0] : undefined);
