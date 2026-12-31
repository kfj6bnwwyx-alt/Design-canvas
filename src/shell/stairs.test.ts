import { describe, expect, it } from 'vitest';
import type { Reading } from '../model/fit.ts';
import { Stairs } from './stairs.ts';

const at = (height: number, viewport: number): Reading => ({ height, viewport });

describe('a staircase and a press', () => {
  it("takes the first growth after a press for the person, and the page's own steps after it for steps", () => {
    const s = new Stairs();
    let prev = at(1000, 800);
    let now = 10_000;
    // The same press, given as a time that differs by a millisecond from one call to the next.
    const press = (n: number) => 10_000 + (n % 2);
    s.moved(now, 200);
    let next = at(1200, 800);
    now += 100;
    s.read(prev, next, { now, inputAt: press(0) });
    expect(s.count).toBe(0);
    for (let i = 1; i <= 3; i++) {
      prev = next;
      s.moved(now, 200);
      now += 100;
      next = at(prev.height + 200, prev.height);
      s.read(prev, next, { now, inputAt: press(i) });
      expect(s.count).toBe(i);
    }
  });
});
