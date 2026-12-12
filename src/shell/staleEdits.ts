// Edits Claude never reports on: one sent and still waiting after a good while, with no run going, is flagged.
import type { Edit } from '../shared/edit.ts';
import { toPayload } from './editSending.ts';
import type { TrackedEdit } from './edits.ts';
import { withRejected } from './rejectedVersions.ts';

/** How long a sent edit may wait before the panel says so. */
export const STALE_AFTER = 10 * 60_000;

/** Waiting at least `STALE_AFTER` with nothing running: a run in progress may still get to it. */
export function isStale(e: Edit | undefined, now: number, working: boolean): boolean {
  if (!e || working || e.status !== 'pending' || typeof e.sentAt !== 'number') return false;
  return now - e.sentAt >= STALE_AFTER;
}

/** The ids of the stale edits among those the server holds. */
export function staleIds(sent: Record<string, Edit>, now: number, working: boolean): Set<string> {
  return new Set(
    Object.values(sent)
      .filter((e) => isStale(e, now, working))
      .map((e) => e.id),
  );
}

/** How long it has waited, in words: "12 min", "2 h". */
export function waitedFor(e: Edit, now: number): string {
  const minutes = Math.max(0, Math.round((now - (e.sentAt ?? now)) / 60_000));
  return minutes < 90 ? `${minutes} min` : `${Math.round(minutes / 60)} h`;
}

/** What sending one edit again carries: the edit as it is on the board, or, for an earlier one, as the server holds it. */
export function resendPayload(
  id: string,
  edits: TrackedEdit[],
  sent: Record<string, Edit>,
  variantName: (group: string) => string | undefined,
): Edit[] {
  const onBoard = edits.find((t) => t.edit.id === id);
  if (!onBoard) return sent[id] ? [sent[id]] : [];
  // What was turned down when its version was chosen goes with it again.
  const rejected = sent[id]?.rejected;
  return withRejected(toPayload([onBoard], variantName), rejected ?? []);
}
