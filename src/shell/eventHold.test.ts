import { describe, expect, it, vi } from 'vitest';
import { eventHold } from './eventHold.ts';

describe('eventHold', () => {
  it('takes an event at once when nothing is in hand', () => {
    const apply = vi.fn();
    eventHold<number>(apply).event(1);
    expect(apply).toHaveBeenCalledWith(1);
  });

  it('keeps only the latest event until the work settles, then takes it', async () => {
    const apply = vi.fn();
    const hold = eventHold<number>(apply);
    let finish: (v: string) => void = () => {};
    const work = hold.during(new Promise<string>((r) => (finish = r)));
    hold.event(1);
    hold.event(2);
    expect(apply).not.toHaveBeenCalled();
    finish('done');
    expect(await work).toBe('done');
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply).toHaveBeenCalledWith(2);
  });

  it('lets go when the work fails, and waits for all the work in hand', async () => {
    const apply = vi.fn();
    const hold = eventHold<number>(apply);
    let finishOne: () => void = () => {};
    const one = hold.during(new Promise<void>((r) => (finishOne = r)));
    const two = hold.during(Promise.reject(new Error('no')));
    hold.event(7);
    await expect(two).rejects.toThrow('no');
    expect(apply).not.toHaveBeenCalled();
    finishOne();
    await one;
    expect(apply).toHaveBeenCalledWith(7);
  });

  it('takes later events through the current handler', () => {
    const first = vi.fn();
    const next = vi.fn();
    const hold = eventHold<number>(first);
    hold.use(next);
    hold.event(3);
    expect(first).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(3);
  });
});
