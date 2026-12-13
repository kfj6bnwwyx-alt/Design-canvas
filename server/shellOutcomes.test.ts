import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

  it('gives a request to the first claim, so one open tab among several acts and answers', async () => {
    const outcomes = new ShellOutcomes();
    const { requestId } = outcomes.start();
    expect(await outcomes.claim(requestId, 'a')).toBe(true);
    expect(await outcomes.claim(requestId, 'b')).toBe(false);
    expect(await outcomes.claim(requestId, 'a')).toBe(false);
  });

  it('gives nothing for a request nobody asked, or one that has been answered or has run out', async () => {
    const outcomes = new ShellOutcomes(1);
    expect(await outcomes.claim('o99', 'a')).toBe(false);
    const late = outcomes.start();
    await late.outcome;
    expect(await outcomes.claim(late.requestId, 'a')).toBe(false);
    const answered = new ShellOutcomes();
    const { requestId } = answered.start();
    answered.report({ requestId });
    expect(await answered.claim(requestId, 'a')).toBe(false);
  });
});

describe('ShellOutcomes claims stick to the tab that won the last one', () => {
  const GRACE = 100;
  const open = new Set(['a', 'b']);
  const make = () => new ShellOutcomes(20_000, (tab) => open.has(tab), GRACE);

  beforeEach(() => {
    vi.useFakeTimers();
    open.clear();
    open.add('a');
    open.add('b');
  });
  afterEach(() => vi.useRealTimers());

  it('gives the first claim ever at once, whichever tab it is from', async () => {
    const outcomes = make();
    expect(await outcomes.claim(outcomes.start().requestId, 'b')).toBe(true);
  });

  it('gives the preferred tab the request over an earlier claim from another tab, within the grace', async () => {
    const outcomes = make();
    await outcomes.claim(outcomes.start().requestId, 'a');
    const { requestId } = outcomes.start();
    const other = outcomes.claim(requestId, 'b');
    await vi.advanceTimersByTimeAsync(GRACE / 2);
    expect(await outcomes.claim(requestId, 'a')).toBe(true);
    expect(await other).toBe(false);
  });

  it('gives another tab the request once the preferred one is no longer connected', async () => {
    const outcomes = make();
    await outcomes.claim(outcomes.start().requestId, 'a');
    open.delete('a');
    expect(await outcomes.claim(outcomes.start().requestId, 'b')).toBe(true);
    // And it is the preferred tab from then on.
    const { requestId } = outcomes.start();
    open.add('a');
    const first = outcomes.claim(requestId, 'a');
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(await first).toBe(true);
  });

  it('gives another tab the request when the preferred one has not claimed within the grace', async () => {
    const outcomes = make();
    await outcomes.claim(outcomes.start().requestId, 'a');
    const { requestId } = outcomes.start();
    const other = outcomes.claim(requestId, 'b');
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(await other).toBe(true);
    expect(await outcomes.claim(requestId, 'a')).toBe(false);
  });
});
