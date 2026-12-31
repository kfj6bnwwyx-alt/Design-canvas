// When each edit was first seen verified, so a screen can tell whether its snapshot was taken after: a verified edit
// is in the app's source, and a snapshot taken once it was shows it, so the screen no longer needs its live page for it
// (restingNeeds.ts). An edit that stops being verified (changed, sent again) is forgotten and starts over.

import type { TrackedEdit } from '../model/edits.ts';

export class VerifiedClock {
  private readonly seen = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Look at every edit: note the ones that have become verified, forget those that aren't any more. Returns the newly verified. */
  note(edits: readonly TrackedEdit[], verified: (t: TrackedEdit) => boolean): TrackedEdit[] {
    const live = new Set<string>();
    const fresh: TrackedEdit[] = [];
    for (const t of edits) {
      if (!verified(t)) continue;
      live.add(t.edit.id);
      if (this.seen.has(t.edit.id)) continue;
      this.seen.set(t.edit.id, this.now());
      fresh.push(t);
    }
    for (const id of [...this.seen.keys()]) if (!live.has(id)) this.seen.delete(id);
    return fresh;
  }

  /** When the edit was first seen verified, or null if it isn't. */
  at = (t: Pick<TrackedEdit, 'edit'>): number | null => this.seen.get(t.edit.id) ?? null;
}
