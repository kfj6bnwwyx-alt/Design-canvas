import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FirstAddresses } from './firstAddresses.ts';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const watching = (a: FirstAddresses, id: string) => {
  let done = false;
  a.settled(id).then(() => {
    done = true;
  });
  return () => done;
};

describe('FirstAddresses', () => {
  it('settles once the page has reported and gone quiet', async () => {
    const a = new FirstAddresses(500, 3000);
    const done = watching(a, 'f');
    a.reported('f');
    await vi.advanceTimersByTimeAsync(499);
    expect(done()).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done()).toBe(true);
  });

  it('waits again when the page moves on after reporting', async () => {
    const a = new FirstAddresses(500, 3000);
    const done = watching(a, 'f');
    a.reported('f');
    await vi.advanceTimersByTimeAsync(400);
    a.reported('f');
    await vi.advanceTimersByTimeAsync(400);
    expect(done()).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(done()).toBe(true);
  });

  it('gives up at the cap for a page that says nothing, or keeps moving', async () => {
    const a = new FirstAddresses(500, 3000);
    const silent = watching(a, 'a');
    const busy = watching(a, 'b');
    for (let t = 0; t < 2900; t += 100) {
      a.reported('b');
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(silent()).toBe(false);
    await vi.advanceTimersByTimeAsync(100);
    expect(silent()).toBe(true);
    expect(busy()).toBe(true);
  });

  it('keeps no track of a screen nobody waits for', async () => {
    const a = new FirstAddresses(500, 3000);
    a.reported('nobody');
    const done = watching(a, 'f');
    await vi.advanceTimersByTimeAsync(3000);
    expect(done()).toBe(true);
  });

  it('answers an earlier wait for the same screen when it is waited for again', async () => {
    const a = new FirstAddresses(500, 3000);
    const first = watching(a, 'f');
    const second = watching(a, 'f');
    await vi.advanceTimersByTimeAsync(0);
    expect(first()).toBe(true);
    expect(second()).toBe(false);
  });
});
