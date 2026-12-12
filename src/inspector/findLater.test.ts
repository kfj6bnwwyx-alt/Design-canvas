import { describe, expect, it, vi } from 'vitest';
import { FIND_EVERY, FIND_FOR, findLater } from './findLater.ts';

/** A timer that runs what it's given when the test says. */
function clock() {
  const queue: (() => void)[] = [];
  return {
    later: (run: () => void) => queue.push(run),
    tick: () => queue.shift()?.(),
    pending: () => queue.length,
  };
}

describe('findLater', () => {
  it('finds what is there at once, without waiting', () => {
    const t = clock();
    const found = vi.fn();
    findLater(() => 'h1', found, t.later);
    expect(found).toHaveBeenCalledExactlyOnceWith('h1');
    expect(t.pending()).toBe(0);
  });

  it('looks again until the page has drawn it, and then stops', () => {
    const t = clock();
    const found = vi.fn();
    let drawn = false;
    findLater(() => (drawn ? 'h1' : null), found, t.later);
    expect(found).not.toHaveBeenCalled();
    t.tick();
    drawn = true;
    t.tick();
    expect(found).toHaveBeenCalledExactlyOnceWith('h1');
    expect(t.pending()).toBe(0);
  });

  it('gives up when the page never has it', () => {
    const t = clock();
    const found = vi.fn();
    const find = vi.fn(() => null);
    findLater(find, found, t.later);
    for (let i = 0; i < 10_000 && t.pending(); i++) t.tick();
    expect(found).not.toHaveBeenCalled();
    expect(find).toHaveBeenCalledTimes(FIND_FOR / FIND_EVERY + 1);
  });
});
