import { describe, expect, it } from 'vitest';
import { MAX_KEYS, ROUTINE_MAX_MS, Routine, type Source } from './routine.ts';

/** Fires of `key` at these times, saying which were routine. */
function fires(routine: Routine, key: Source, times: number[], part?: string): boolean[] {
  return times.map((t) => routine.seen(key, t, part));
}

describe('Routine', () => {
  it('takes what fires a third time at a steady period as routine', () => {
    expect(fires(new Routine(), {}, [0, 1000, 2000, 3000])).toEqual([false, false, true, true]);
  });

  it('allows the jitter of a timer', () => {
    expect(fires(new Routine(), {}, [0, 1000, 2080, 3010, 4040])).toEqual([false, false, true, true, true]);
  });

  it('never takes something as routine that comes further apart than a few seconds', () => {
    const every = ROUTINE_MAX_MS + 1000;
    expect(fires(new Routine(), {}, [0, every, 2 * every, 3 * every])).toEqual([false, false, false, false]);
  });

  it('isn’t fooled by something that comes at changing times', () => {
    expect(fires(new Routine(), {}, [0, 300, 2000, 2400, 5000])).toEqual([false, false, false, false, false]);
  });

  it('takes a source that stops and starts again as news, until it’s steady again', () => {
    expect(fires(new Routine(), {}, [0, 1000, 2000, 30_000, 31_000, 32_000])).toEqual([
      false,
      false,
      true,
      false,
      false,
      true,
    ]);
  });

  it('keeps each source apart', () => {
    const routine = new Routine();
    const clock = {};
    fires(routine, clock, [0, 1000, 2000]);
    expect(routine.seen({}, 2500)).toBe(false);
    expect(routine.seen(clock, 3000)).toBe(true);
  });

  it('follows a timer by its key, and each kind of change to an element apart', () => {
    const routine = new Routine();
    expect(fires(routine, 's1@1000', [0, 1000, 2000])).toEqual([false, false, true]);
    const element = {};
    expect(fires(routine, element, [0, 1000, 2000], 'childList')).toEqual([false, false, true]);
    expect(fires(routine, element, [300, 1300, 2300], '@data-left')).toEqual([false, false, true]);
    expect(routine.seen(element, 2400, '@hidden')).toBe(false);
  });

  it('keeps no more than so many keys, forgetting them all past that', () => {
    const routine = new Routine();
    fires(routine, 'poll', [0, 1000, 2000]);
    for (let i = 0; i < MAX_KEYS; i++) routine.seen(`one-off ${i}`, 2500);
    expect(routine.seen('poll', 3000)).toBe(false);
  });
});
