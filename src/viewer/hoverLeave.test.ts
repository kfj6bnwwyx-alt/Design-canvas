import { describe, expect, it } from 'vitest';
import { AWAY_MS, HoverWatch } from './hoverLeave.ts';

describe('HoverWatch', () => {
  it('tells a screen its mode once when the pointer is back on the board, however long it moves about there', () => {
    const watch = new HoverWatch();
    expect(watch.seen(0)).toEqual([]);
    watch.heard('f_a', true);
    expect(watch.seen(10)).toEqual(['f_a']);
    expect(watch.seen(26)).toEqual([]);
    expect(watch.seen(42)).toEqual([]);
  });

  it('tells it again when the pointer comes back after being away, as its inspector doesn’t say so twice', () => {
    const watch = new HoverWatch();
    watch.heard('f_a', true);
    watch.seen(0);
    expect(watch.seen(AWAY_MS + 1)).toEqual(['f_a']);
    expect(watch.seen(AWAY_MS + 17)).toEqual([]);
  });

  it('forgets a screen whose inspector heard the pointer leave', () => {
    const watch = new HoverWatch();
    watch.heard('f_a', true);
    watch.heard('f_b', true);
    watch.heard('f_a', false);
    expect(watch.seen(0)).toEqual(['f_b']);
    watch.heard('f_b', false);
    expect(watch.seen(AWAY_MS * 2)).toEqual([]);
  });
});
