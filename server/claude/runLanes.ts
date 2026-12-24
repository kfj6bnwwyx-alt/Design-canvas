import type { WaitReason } from '../../src/shared/claude.ts';
import { overlaps, type Scope, waitsFor } from './runScope.ts';

/** The most runs that ever go at once: one person answers every question they ask, in one narrow panel. */
export const MAX_RUNS = 2;

/**
 * How many runs may go at once here: two, or one with `CANVAS_RUNS_AT_ONCE=1`. A number it can't have is taken as the
 * nearest it can, and what is no number as if nothing was said.
 */
export function runsAtOnce(asked: string | undefined): number {
  const n = asked?.trim() ? Number(asked) : Number.NaN;
  return Number.isNaN(n) ? MAX_RUNS : Math.min(MAX_RUNS, Math.max(1, Math.floor(n)));
}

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

/** Why each waiting request hasn't started, by id: what a running one has to do with it says more than how many go. */
export function whyWaiting(queued: Lane[], running: Lane[], limit: number): Map<string, WaitReason> {
  return new Map(
    queued.map(({ id, scope }) => {
      const its = running.map((r) => waitsFor(scope, r.scope)).find((why) => why !== undefined);
      return [id, its ?? (running.length >= limit ? 'full' : 'behind')];
    }),
  );
}
