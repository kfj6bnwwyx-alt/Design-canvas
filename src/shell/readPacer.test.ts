import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReadPacer } from './readPacer.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('ReadPacer', () => {
  it('reads once for pokes that come together', () => {
    const read = vi.fn();
    const pacer = new ReadPacer(read, 300);
    pacer.poke();
    pacer.poke();
    pacer.poke();
    vi.advanceTimersByTime(0);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('never reads twice within its gap, and reads after it when poked meanwhile', () => {
    const read = vi.fn();
    const pacer = new ReadPacer(read, 300);
    pacer.poke();
    vi.advanceTimersByTime(0);
    pacer.poke();
    vi.advanceTimersByTime(299);
    expect(read).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('reads nothing once cancelled', () => {
    const read = vi.fn();
    const pacer = new ReadPacer(read, 300);
    pacer.poke();
    pacer.cancel();
    vi.advanceTimersByTime(1000);
    expect(read).not.toHaveBeenCalled();
  });
});
