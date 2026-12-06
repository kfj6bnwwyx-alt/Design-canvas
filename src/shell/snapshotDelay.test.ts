import { describe, expect, it } from 'vitest';
import { OVERDUE_SPREAD, SNAPSHOT_SPREAD } from '../shared/snapshots.ts';
import { snapshotDelay } from './snapshotDelay.ts';

describe('snapshotDelay', () => {
  it("is the same for a screen on every load, as the inspector's own state goes with each", () => {
    expect(snapshotDelay('f_abc', false)).toBe(snapshotDelay('f_abc', false));
    expect(snapshotDelay('f_abc', true)).toBe(snapshotDelay('f_abc', true));
  });

  it("spreads a board's screens across the spread, so they aren't all written out at once", () => {
    const delays = Array.from({ length: 12 }, (_, i) => snapshotDelay(`f_${i}`, false));
    for (const d of delays) expect(d >= 0 && d < SNAPSHOT_SPREAD).toBe(true);
    expect(new Set(delays.map((d) => Math.floor(d / 500))).size).toBeGreaterThanOrEqual(5);
  });

  it('is shorter for a screen overdue for one, still spread, so one reloading every few seconds can still be taken', () => {
    const delays = Array.from({ length: 12 }, (_, i) => snapshotDelay(`f_${i}`, true));
    for (const d of delays) expect(d >= 0 && d < OVERDUE_SPREAD).toBe(true);
    expect(new Set(delays.map((d) => Math.floor(d / 125))).size).toBeGreaterThanOrEqual(5);
  });
});
