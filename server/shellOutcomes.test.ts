import { describe, expect, it } from 'vitest';
import { ShellOutcomes } from './shellOutcomes.ts';

describe('ShellOutcomes', () => {
  it("hands back the canvas's answer", async () => {
    const outcomes = new ShellOutcomes();
    const { requestId, outcome } = outcomes.start();
    expect(outcomes.report({ requestId, skipped: ['.gone'] })).toBe(true);
    expect(await outcome).toEqual({ skipped: ['.gone'] });
  });

  it("says when the canvas didn't answer in time, and ignores a late answer", async () => {
    const outcomes = new ShellOutcomes(1);
    const { requestId, outcome } = outcomes.start();
    expect(await outcome).toBeNull();
    expect(outcomes.report({ requestId })).toBe(false);
  });
});
