// Which screens at rest are woken to be counted by Show similar: as the snapshot refresh does (restingRefresh.ts), a
// couple at a time and those in view first, never while the board is being dragged or panned, in a tab nobody sees or
// with the app down. A wake for this isn't use, so a screen rests again once it has said its count.

import { type Candidate, REFRESH_AT_ONCE } from './resting.ts';
import type { Calm } from './restingRefresh.ts';
import type { SimilarCounts } from './similarCounts.ts';

export function screensToCount(
  cands: readonly Candidate[],
  counts: Pick<SimilarCounts, 'wants' | 'holds'>,
  calm: Calm,
  atOnce = REFRESH_AT_ONCE,
): string[] {
  if (calm.moving() || !calm.visible() || calm.appUp?.() === false) return [];
  // One woken keeps its place until it has said its count, not only until its page is there.
  const room = atOnce - cands.filter((c) => c.waking || counts.holds(c.id)).length;
  if (room <= 0) return [];
  return cands
    .filter((c) => c.resting && !c.waking && counts.wants(c.id))
    .sort((a, b) => Number(b.inView) - Number(a.inView))
    .slice(0, room)
    .map((c) => c.id);
}
