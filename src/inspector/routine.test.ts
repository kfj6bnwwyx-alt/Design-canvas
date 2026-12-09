import { describe, expect, it } from 'vitest';
import { MAX_KEYS, ROUTINE_MAX_MS, ROUTINE_SPAN_MS, Routine, type Source } from './routine.ts';

/** Fires of `key` at these times, saying which were routine. */
function fires(routine: Routine, key: Source, times: number[], part?: string): boolean[] {
  return times.map((t) => routine.seen(key, t, part));
}

describe('Routine', () => {
  it('takes a poll as routine from its third round, at a steady period, once it has gone on a while', () => {
    expect(fires(new Routine(), {}, [0, 2500, 5000, 7500])).toEqual([false, false, true, true]);
    expect(fires(new Routine(), {}, [0, 5000, 10_000])).toEqual([false, false, true]);
  });

  it('takes a clock as routine once it has kept going `ROUTINE_SPAN_MS`', () => {
    const ticks = Array.from({ length: 7 }, (_, i) => i * 1000);
    expect(fires(new Routine(), {}, ticks)).toEqual(ticks.map((t) => t >= ROUTINE_SPAN_MS));
  });

  it('never takes a burst of the same step as routine: a staggered entrance, a typewriter', () => {
    const stagger = Array.from({ length: 12 }, (_, i) => 300 + i * 300);
    expect(fires(new Routine(), 'sleep@300', stagger).some(Boolean)).toBe(false);
    const typing = Array.from({ length: 40 }, (_, i) => i * 50);
    expect(fires(new Routine(), 'sleep@50', typing).some(Boolean)).toBe(false);
  });

  it('takes something fast as routine once it has kept going `ROUTINE_SPAN_MS`', () => {
    const ticks = Array.from({ length: 300 }, (_, i) => i * 16);
    const routine = fires(new Routine(), {}, ticks);
    expect(routine.indexOf(true) * 16).toBe(ROUTINE_SPAN_MS);
  });

  it('allows the jitter of a timer', () => {
    expect(fires(new Routine(), {}, [0, 2500, 5080, 7510, 10_040])).toEqual([false, false, true, true, true]);
  });

  it('never takes something as routine that comes further apart than a few seconds', () => {
    const every = ROUTINE_MAX_MS + 1000;
    expect(fires(new Routine(), {}, [0, every, 2 * every, 3 * every])).toEqual([false, false, false, false]);
  });

  it('isn’t fooled by something that comes at changing times', () => {
    expect(fires(new Routine(), {}, [0, 300, 2000, 2400, 5000, 9000])).toEqual([
      false,
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it('takes a source that stops and starts again as news, until it has gone on a while again', () => {
    expect(fires(new Routine(), {}, [0, 2500, 5000, 30_000, 32_500, 35_000])).toEqual([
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
    fires(routine, clock, [0, 2500, 5000]);
    expect(routine.seen({}, 6000)).toBe(false);
    expect(routine.seen(clock, 7500)).toBe(true);
  });

  it('follows a timer by its key, and each kind of change to an element apart', () => {
    const routine = new Routine();
    expect(fires(routine, 's1@2500', [0, 2500, 5000])).toEqual([false, false, true]);
    const element = {};
    expect(fires(routine, element, [0, 2500, 5000], 'childList')).toEqual([false, false, true]);
    expect(fires(routine, element, [300, 2800, 5300], '@data-left')).toEqual([false, false, true]);
    expect(routine.seen(element, 5400, '@hidden')).toBe(false);
  });

  it('keeps no more than so many keys, forgetting them all past that', () => {
    const routine = new Routine();
    expect(fires(routine, 'poll', [0, 2500, 5000])).toEqual([false, false, true]);
    for (let i = 0; i < MAX_KEYS; i++) routine.seen(`one-off ${i}`, 6000);
    expect(routine.seen('poll', 7500)).toBe(false);
  });
});
