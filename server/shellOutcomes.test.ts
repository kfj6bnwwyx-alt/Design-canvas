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

  it('gives a request to the first claim, so one open tab among several acts and answers', () => {
    const outcomes = new ShellOutcomes();
    const { requestId } = outcomes.start();
    expect(outcomes.claim(requestId)).toBe(true);
    expect(outcomes.claim(requestId)).toBe(false);
  });

  it('gives nothing for a request nobody asked, or one that has been answered or has run out', async () => {
    const outcomes = new ShellOutcomes(1);
    expect(outcomes.claim('o99')).toBe(false);
    const late = outcomes.start();
    await late.outcome;
    expect(outcomes.claim(late.requestId)).toBe(false);
    const answered = new ShellOutcomes();
    const { requestId } = answered.start();
    answered.report({ requestId });
    expect(answered.claim(requestId)).toBe(false);
  });
});
