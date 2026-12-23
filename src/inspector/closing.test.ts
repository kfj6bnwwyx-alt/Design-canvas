import { describe, expect, it } from 'vitest';
import { CLOSE_CAP, LOOK_EVERY, REST_FOR, whenClosed } from './closing.ts';

/** Run it on a clock of its own: `at` says what is so at each time. */
function run(at: {
  closed: (ms: number) => boolean;
  moving: (ms: number) => boolean;
  stopped?: (ms: number) => boolean;
}) {
  let now = 0;
  const said: { closed: boolean; at: number }[] = [];
  const queue: { run: () => void; ms: number }[] = [];
  whenClosed(
    () => at.closed(now),
    () => at.moving(now),
    () => at.stopped?.(now) ?? false,
    (closed) => said.push({ closed, at: now }),
    (run, ms) => queue.push({ run, ms }),
  );
  for (let next = queue.shift(); next; next = queue.shift()) {
    now += next.ms;
    next.run();
  }
  return said;
}

describe('whether a menu closed on a key', () => {
  it('is told at once when it has gone, and when nothing began to move', () => {
    expect(run({ closed: () => true, moving: () => false })).toEqual([{ closed: true, at: 0 }]);
    expect(run({ closed: () => false, moving: () => false })).toEqual([{ closed: false, at: 0 }]);
  });

  it('waits for one on its way out, and is what that came to', () => {
    const [gone] = run({ closed: (ms) => ms >= 300, moving: (ms) => ms < 300 });
    expect(gone.closed).toBe(true);
    expect(gone.at).toBeLessThan(300 + LOOK_EVERY);
    const [stayed] = run({ closed: () => false, moving: (ms) => ms < 300 });
    expect(stayed.closed).toBe(false);
    expect(stayed.at).toBeLessThanOrEqual(300 + REST_FOR + 2 * LOOK_EVERY);
  });

  it('allows for one taken out a little after its animation ended', () => {
    expect(run({ closed: (ms) => ms >= 280, moving: (ms) => ms < 200 })[0].closed).toBe(true);
  });

  it('gives up on what never stops moving, and says nothing once the page has been used again', () => {
    expect(run({ closed: () => false, moving: () => true })).toEqual([{ closed: false, at: CLOSE_CAP }]);
    expect(run({ closed: () => false, moving: () => true, stopped: (ms) => ms > 100 })).toEqual([]);
  });
});
