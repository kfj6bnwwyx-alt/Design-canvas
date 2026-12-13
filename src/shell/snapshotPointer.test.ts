import { describe, expect, it } from 'vitest';
import { POINTER_AFTER, takePointerWhenSettled } from './snapshotPointer.ts';

function clock() {
  const waiting: { run: () => void; ms: number; live: boolean }[] = [];
  return {
    later: (run: () => void, ms: number) => {
      const t = { run, ms, live: true };
      waiting.push(t);
      return t;
    },
    cancel: (t: unknown) => {
      (t as { live: boolean }).live = false;
    },
    fire: () => {
      for (const t of waiting) if (t.live) t.run();
    },
    waiting,
  };
}

describe('takePointerWhenSettled', () => {
  it('opens only after the snapshot has been readable for a moment', () => {
    const c = clock();
    const seen: boolean[] = [];
    takePointerWhenSettled(true, (v) => seen.push(v), c.later, c.cancel);
    expect(seen).toEqual([]);
    expect(c.waiting[0].ms).toBe(POINTER_AFTER);
    c.fire();
    expect(seen).toEqual([true]);
  });

  it('closes at once when the snapshot is not readable', () => {
    const c = clock();
    const seen: boolean[] = [];
    takePointerWhenSettled(false, (v) => seen.push(v), c.later, c.cancel);
    expect(seen).toEqual([false]);
    expect(c.waiting).toHaveLength(0);
  });

  it('opens nothing if it is stopped before the moment is up', () => {
    const c = clock();
    const seen: boolean[] = [];
    const stop = takePointerWhenSettled(true, (v) => seen.push(v), c.later, c.cancel);
    stop();
    c.fire();
    expect(seen).toEqual([]);
  });
});
