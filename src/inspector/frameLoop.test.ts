import { describe, expect, it, vi } from 'vitest';
import { FrameLoop } from './frameLoop.ts';

/** Animation frames run by hand: `run` calls whatever was asked for since the last one. */
function frames() {
  let queued: (() => void)[] = [];
  return {
    request: (fn: () => void) => {
      queued.push(fn);
    },
    run: () => {
      const now = queued;
      queued = [];
      for (const fn of now) fn();
    },
    waiting: () => queued.length,
  };
}

describe('FrameLoop', () => {
  it('asks for no frame until woken', () => {
    const f = frames();
    new FrameLoop(vi.fn(), () => true, f.request);
    expect(f.waiting()).toBe(0);
  });

  it('keeps ticking while there is something to follow', () => {
    const f = frames();
    const tick = vi.fn();
    const loop = new FrameLoop(tick, () => true, f.request);
    loop.wake();
    f.run();
    f.run();
    f.run();
    expect(tick).toHaveBeenCalledTimes(3);
    expect(f.waiting()).toBe(1);
  });

  it('ticks once more after the last thing goes, then stops', () => {
    const f = frames();
    const tick = vi.fn();
    let busy = true;
    const loop = new FrameLoop(tick, () => busy, f.request);
    loop.wake();
    f.run();
    busy = false;
    f.run();
    expect(tick).toHaveBeenCalledTimes(2);
    expect(f.waiting()).toBe(0);
  });

  it('ticks once when woken with nothing to follow, so what was drawn gets cleared', () => {
    const f = frames();
    const tick = vi.fn();
    const loop = new FrameLoop(tick, () => false, f.request);
    loop.wake();
    f.run();
    expect(tick).toHaveBeenCalledTimes(1);
    expect(f.waiting()).toBe(0);
  });

  it('asks for one frame however often it is woken', () => {
    const f = frames();
    const loop = new FrameLoop(vi.fn(), () => true, f.request);
    loop.wake();
    loop.wake();
    f.run();
    loop.wake();
    expect(f.waiting()).toBe(1);
  });

  it('starts again when woken after stopping', () => {
    const f = frames();
    const tick = vi.fn();
    const loop = new FrameLoop(tick, () => false, f.request);
    loop.wake();
    f.run();
    loop.wake();
    f.run();
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('carries on, and can still be woken, after a tick throws', () => {
    const f = frames();
    let n = 0;
    const tick = vi.fn(() => {
      n++;
      if (n === 1) throw new Error('page bug');
    });
    const loop = new FrameLoop(tick, () => true, f.request);
    loop.wake();
    expect(() => f.run()).toThrow('page bug');
    f.run();
    expect(tick).toHaveBeenCalledTimes(2);
  });

  it('can be woken again after asking whether it is busy throws', () => {
    const f = frames();
    const tick = vi.fn();
    let odd = true;
    const loop = new FrameLoop(
      tick,
      () => {
        if (odd) throw new Error('page bug');
        return false;
      },
      f.request,
    );
    loop.wake();
    expect(() => f.run()).toThrow('page bug');
    odd = false;
    loop.wake();
    f.run();
    expect(tick).toHaveBeenCalledTimes(2);
  });
});
