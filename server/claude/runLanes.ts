import { overlaps, type Scope } from './runScope.ts';

/** The most runs that ever go at once: one person answers every question they ask, in one narrow panel. */
export const MAX_RUNS = 2;

/** How many runs may go at once here: one, unless `CANVAS_RUNS_AT_ONCE=2` while two are being built. */
export const runsAtOnce = (asked: string | undefined): number => (asked === String(MAX_RUNS) ? MAX_RUNS : 1);

/** A request, running or waiting, and what it's about. */
export interface Lane {
  id: string;
  scope: Scope;
}

/**
 * The waiting request to start now, if one can: the first that is about nothing a running one is about, nor one waiting
 * ahead of it, so that a request for the whole project is never passed for good by smaller ones.
 */
export function nextToStart(queued: Lane[], running: Lane[], limit: number): string | undefined {
  if (running.length >= limit) return undefined;
  const ahead = [...running];
  for (const lane of queued) {
    if (!ahead.some((other) => overlaps(other.scope, lane.scope))) return lane.id;
    ahead.push(lane);
  }
  return undefined;
}
