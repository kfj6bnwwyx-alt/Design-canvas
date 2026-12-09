import { afterEach, describe, expect, it, vi } from 'vitest';
import { SlowClock } from './slowClock.ts';

describe('SlowClock', () => {
  afterEach(() => vi.useRealTimers());

  it('moves on by itself, once for every listener, and the same time between ticks', () => {
    vi.useFakeTimers({ now: 0 });
    const clock = new SlowClock(30_000);
    const a = vi.fn();
    const b = vi.fn();
    const stopA = clock.subscribe(a);
    const stopB = clock.subscribe(b);
    expect(clock.now()).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(clock.now()).toBe(0);
    vi.advanceTimersByTime(20_000);
    expect(clock.now()).toBe(30_000);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(1);
    stopA();
    stopB();
  });

  it('stops when nobody is listening, and is current again for the next', () => {
    vi.useFakeTimers({ now: 0 });
    const clock = new SlowClock(30_000);
    clock.subscribe(() => {})();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(95_000);
    clock.subscribe(() => {});
    expect(clock.now()).toBe(95_000);
  });
});
