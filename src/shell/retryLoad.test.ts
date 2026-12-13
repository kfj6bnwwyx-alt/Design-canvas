import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { retryLoad } from './retryLoad.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('retryLoad', () => {
  it('tries again after each failure until one works, then stops', async () => {
    const results = [false, 'throw', true];
    const attempt = vi.fn(async () => {
      const r = results.shift();
      if (r === 'throw') throw new Error('down');
      return r === true;
    });
    const onFail = vi.fn();
    retryLoad(attempt, onFail, 100);
    await vi.advanceTimersByTimeAsync(0);
    expect(onFail).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(100);
    expect(onFail).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(100);
    expect(attempt).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(1000);
    expect(attempt).toHaveBeenCalledTimes(3);
    expect(onFail).toHaveBeenCalledTimes(2);
  });

  it('stops when told to', async () => {
    const attempt = vi.fn(async () => false);
    const stop = retryLoad(attempt, () => {}, 100);
    await vi.advanceTimersByTimeAsync(0);
    stop();
    await vi.advanceTimersByTimeAsync(1000);
    expect(attempt).toHaveBeenCalledTimes(1);
  });
});
