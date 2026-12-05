import { describe, expect, it } from 'vitest';
import { boundWheel, MAX_WHEEL_DELTA, WheelBudget } from './wheelBudget.ts';

describe('boundWheel', () => {
  it('leaves an ordinary wheel alone', () => {
    expect(boundWheel({ dx: 3, dy: -120, zoom: false })).toEqual({ dx: 3, dy: -120, zoom: false });
  });

  it('bounds each delta to what one real event could be', () => {
    expect(boundWheel({ dx: -1e9, dy: 1e9, zoom: true })).toEqual({
      dx: -MAX_WHEEL_DELTA,
      dy: MAX_WHEEL_DELTA,
      zoom: true,
    });
  });
});

describe('WheelBudget', () => {
  it('takes a steady stream of real wheel events', () => {
    const budget = new WheelBudget();
    for (let t = 0; t < 2000; t += 8) expect(budget.take({ dx: 0, dy: 120, zoom: false }, t)).not.toBeNull();
  });

  it('takes every event of an uncoalesced 1000 Hz mouse, and of a fast trackpad', () => {
    for (const [every, dy] of [
      [1, 12],
      [1, 48],
      [1000 / 240, 200],
      [1000 / 120, 600],
    ]) {
      const budget = new WheelBudget();
      for (let t = 0; t < 1000; t += every)
        expect(budget.take({ dx: 0, dy, zoom: false }, t), `${every} ${dy}`).not.toBeNull();
    }
  });

  it('refuses more distance in one moment than a fling', () => {
    const budget = new WheelBudget();
    const taken = Array.from({ length: 20 }, () => budget.take({ dx: 0, dy: 800, zoom: false }, 0)).filter(Boolean);
    expect(taken.length).toBe(10);
  });

  it('takes more once the moment has passed', () => {
    const budget = new WheelBudget();
    for (let i = 0; i < 10; i++) budget.take({ dx: 0, dy: 800, zoom: false }, 0);
    expect(budget.take({ dx: 0, dy: 1, zoom: false }, 0)).toBeNull();
    expect(budget.take({ dx: 0, dy: 1, zoom: false }, 100)).not.toBeNull();
  });
});
