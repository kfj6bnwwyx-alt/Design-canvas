import { describe, expect, it } from 'vitest';
import { record, startHistory, stepBack, stepForward } from './history.ts';

describe('history', () => {
  it('goes back and forward through what was recorded', () => {
    const h = record(record(startHistory(1), 2), 3);
    expect(stepBack(h).present).toBe(2);
    expect(stepBack(stepBack(h)).present).toBe(1);
    expect(stepForward(stepBack(stepBack(h))).present).toBe(2);
    expect(stepForward(stepForward(stepBack(stepBack(h)))).present).toBe(3);
  });

  it('stays put at either end', () => {
    const h = startHistory(1);
    expect(stepBack(h)).toBe(h);
    expect(stepForward(h)).toBe(h);
  });

  it('forgets what was undone once something new happens', () => {
    const h = record(stepBack(record(startHistory(1), 2)), 3);
    expect(h.future).toEqual([]);
    expect(stepBack(h).present).toBe(1);
  });

  it('keeps a limited number of steps', () => {
    let h = startHistory(0);
    for (let i = 1; i <= 150; i++) h = record(h, i);
    expect(h.past).toHaveLength(100);
    expect(h.past[0]).toBe(50);
  });
});
