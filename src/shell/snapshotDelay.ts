// How long a screen's inspector puts off a snapshot once its page is still (SPEC.md, "Last-seen snapshots"). A board's
// screens load together, so each waits a moment of its own, to spread the work of writing pages out over the board's
// one renderer thread. It's picked from the screen's id, so it's the same on every load (the inspector's state goes
// with each), and it's shorter for a screen overdue for one, which may be reloading too often to wait the full spread.

import { OVERDUE_SPREAD, SNAPSHOT_SPREAD } from '../shared/snapshots.ts';

/**
 * A number in [0, 1) from a screen's id, the same every time: FNV-1a, then mixed (murmur3's finish) so ids that differ
 * only at the end, as screens added one after another do, land far apart.
 */
function spot(frameId: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < frameId.length; i++) h = Math.imul(h ^ frameId.charCodeAt(i), 0x01000193);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 2 ** 32;
}

/** The screen's delay in ms: within `SNAPSHOT_SPREAD`, or `OVERDUE_SPREAD` once it's overdue. */
export function snapshotDelay(frameId: string, overdue: boolean): number {
  return Math.floor(spot(frameId) * (overdue ? OVERDUE_SPREAD : SNAPSHOT_SPREAD));
}
