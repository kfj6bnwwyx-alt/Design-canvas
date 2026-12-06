import { describe, expect, it } from 'vitest';
import { TimerKeys } from './timerKeys.ts';

describe('TimerKeys', () => {
  it('names a timer for its code and delay: the same for each closure the same code makes', () => {
    const keys = new TimerKeys();
    const make = () => () => {};
    expect(keys.keyOf(make(), 2500)).toBe(keys.keyOf(make(), 2500));
    expect(keys.keyOf(make(), 4000)).not.toBe(keys.keyOf(make(), 2500));
    expect(keys.keyOf(() => 'other', 2500)).not.toBe(keys.keyOf(make(), 2500));
  });

  it('gives every promise’s `resolve` one name, so an `await` on a sleep is the same timer each round', () => {
    const keys = new TimerKeys();
    let first: unknown;
    let second: unknown;
    new Promise((r) => {
      first = r;
    });
    new Promise((r) => {
      second = r;
    });
    expect(keys.keyOf(first as object, 1000)).toBe(keys.keyOf(second as object, 1000));
  });

  it('reads a function whose source can’t be had as any other such', () => {
    const keys = new TimerKeys();
    // `Function.prototype.toString` throws for what isn't a function.
    expect(keys.keyOf({}, 0)).toBe('s0@0');
  });

  it('takes a delay that isn’t a number as none', () => {
    expect(new TimerKeys().keyOf(() => {}, '2500')).toMatch(/@0$/);
  });
});
