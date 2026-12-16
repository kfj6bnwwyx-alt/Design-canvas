import { afterEach, describe, expect, it, vi } from 'vitest';
import { styleChanges } from './styleChanges.ts';

afterEach(() => vi.useRealTimers());

describe('styleChanges', () => {
  it('keeps a count per screen, starting over at a new page', () => {
    styleChanges.set('a', 3);
    expect(styleChanges.count('a')).toBe(3);
    expect(styleChanges.count('b')).toBe(0);
    styleChanges.reset('a');
    expect(styleChanges.count('a')).toBe(0);
  });

  it('resolves once every screen asked has answered', async () => {
    const asked: Array<[string, string]> = [];
    let done = false;
    const refreshed = styleChanges
      .refresh(['a', 'b'], (f, id) => asked.push([f, id]))
      .then(() => {
        done = true;
      });
    await Promise.resolve();
    styleChanges.answered(asked[0][1]);
    await Promise.resolve();
    expect(done).toBe(false);
    styleChanges.answered(asked[1][1]);
    await refreshed;
    expect(done).toBe(true);
  });

  it('does not wait for a screen that says nothing', async () => {
    vi.useFakeTimers();
    const refreshed = styleChanges.refresh(['a'], () => {}, 400);
    await vi.advanceTimersByTimeAsync(400);
    await expect(refreshed).resolves.toBeUndefined();
  });
});
