import { describe, expect, it, vi } from 'vitest';
import type { FrameControl } from './frameWrap.ts';
import { LateFrames } from './lateFrames.ts';
import { BUDGET_MS, Leeway, REFILL_PER_MINUTE, WINDOW_MS } from './leeway.ts';

function setUp() {
  const clock = { now: 0 };
  const frames = {
    hold: vi.fn(),
    release: vi.fn(),
    held: vi.fn(() => false),
    onChange: vi.fn(),
    onFrame: vi.fn(),
    frame: vi.fn(),
  } satisfies FrameControl;
  const watch = vi.fn();
  const timers: { at: number; fn: () => void }[] = [];
  const later = (fn: () => void, ms: number) => {
    const timer = { at: clock.now + ms, fn };
    timers.push(timer);
    return () => timers.splice(timers.indexOf(timer), 1);
  };
  /** Time passing, with what was due run on the way. */
  const pass = (ms: number) => {
    const end = clock.now + ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      clock.now = due.at;
      due.fn();
    }
    clock.now = end;
  };
  const late = new LateFrames(frames, new Leeway(() => clock.now), { watch }, later);
  return { clock, frames, watch, late, pass };
}

describe('LateFrames', () => {
  it('holds and lets go as asked, watching for changes only while held', () => {
    const { frames, watch, late } = setUp();
    late.hold();
    expect(frames.hold).toHaveBeenCalledOnce();
    expect(watch).toHaveBeenLastCalledWith(true);
    late.release();
    expect(frames.release).toHaveBeenCalledOnce();
    expect(watch).toHaveBeenLastCalledWith(false);
  });

  it('lets held frames run for a while when the page changes, then holds them again', () => {
    const { frames, late, pass } = setUp();
    late.hold();
    late.stir();
    expect(frames.release).toHaveBeenCalledOnce();
    pass(WINDOW_MS - 10);
    expect(frames.hold).toHaveBeenCalledOnce();
    pass(20);
    expect(frames.hold).toHaveBeenCalledTimes(2);
  });

  it('stays open while changes keep coming, and goes by the last of them', () => {
    const { frames, late, pass } = setUp();
    late.hold();
    late.stir();
    pass(1500);
    late.stir();
    pass(1000);
    expect(frames.hold).toHaveBeenCalledOnce();
    expect(frames.release).toHaveBeenCalledOnce();
    pass(1000);
    expect(frames.hold).toHaveBeenCalledTimes(2);
  });

  it('does nothing for a change while not held', () => {
    const { frames, late } = setUp();
    late.stir();
    expect(frames.release).not.toHaveBeenCalled();
  });

  it('doesn’t hold again at the end of a window if the screen came into use meanwhile', () => {
    const { frames, late, pass } = setUp();
    late.hold();
    late.stir();
    late.release();
    pass(WINDOW_MS * 2);
    expect(frames.hold).toHaveBeenCalledOnce();
  });

  it('stops letting a page that changes without end run, once the budget is spent', () => {
    const { frames, late, pass } = setUp();
    late.hold();
    let open = 0;
    for (let s = 0; s < 30; s++) {
      late.stir();
      const before = frames.hold.mock.calls.length - frames.release.mock.calls.length;
      pass(1000);
      if (before === 0) open += 1000;
    }
    // Counted a second at a time, so up to a second over at each end.
    expect(open).toBeLessThanOrEqual(BUDGET_MS + (30 / 60) * REFILL_PER_MINUTE + 2000);
    expect(open).toBeLessThan(15_000);
  });

  it('passes on what’s kept, and the browser’s own frames', () => {
    const { frames, late } = setUp();
    late.held();
    late.frame(() => {});
    const fn = () => {};
    late.onChange(fn);
    expect(frames.held).toHaveBeenCalled();
    expect(frames.frame).toHaveBeenCalled();
    expect(frames.onChange).toHaveBeenCalledWith(fn);
  });
});
