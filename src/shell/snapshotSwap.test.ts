import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PRESS_WAIT } from './pressHold.ts';
import { framesToShow } from './snapshotSwap.ts';
import { SnapshotWindows, SWAP_WAIT } from './snapshotWindows.ts';

const src = (v: number, page = 's1') => `http://draft/snapshot/${page}?v=${v}`;

function frame(at: string) {
  const win = {} as MessageEventSource;
  const el = { contentWindow: win, getAttribute: () => at } as unknown as HTMLIFrameElement;
  return { el, win };
}

describe('framesToShow', () => {
  const shown = { src: src(1), reading: true };

  it('keeps a readable snapshot on screen while a newer one of its page loads, one at a time', () => {
    expect(framesToShow(shown, null, src(2))).toEqual([src(1), src(2)]);
    expect(framesToShow(shown, src(2), src(3))).toEqual([src(1), src(2)]);
  });

  it('replaces at once a snapshot that can’t be read, another page’s, and none', () => {
    expect(framesToShow({ ...shown, reading: false }, null, src(2))).toEqual([src(2)]);
    expect(framesToShow(shown, null, src(1, 's2'))).toEqual([src(1, 's2')]);
    expect(framesToShow(null, null, src(2))).toEqual([src(2)]);
    expect(framesToShow(shown, null, src(1))).toEqual([src(1)]);
  });
});

describe('a newer snapshot’s frame', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function replacing() {
    const windows = new SnapshotWindows();
    const old = frame(src(1));
    windows.register('a', old.el);
    windows.welcomed('a', old.win);
    windows.ready('a', old.win);
    const next = frame(src(2));
    windows.register('a', next.el, true);
    const then = vi.fn();
    const becomesReadable = () => {
      windows.welcomed('a', next.win);
      windows.ready('a', next.win, then);
    };
    return { windows, old, next, then, becomesReadable };
  }

  it('leaves the screen readable on the old frame until it can be read, then takes its place', () => {
    const { windows, old, next, then, becomesReadable } = replacing();
    expect(windows.iframe('a')).toBe(old.el);
    expect(windows.isReading('a')).toBe(true);
    expect(windows.isLoading('a', next.win)).toBe(true);
    expect(windows.frameOf(next.win)).toBe('a');
    becomesReadable();
    expect(windows.iframe('a')).toBe(next.el);
    expect(windows.isReading('a')).toBe(true);
    expect(then).toHaveBeenCalledOnce();
    windows.release('a', old.el);
    expect(windows.iframe('a')).toBe(next.el);
  });

  it('waits for a press on the old frame to be heard', () => {
    const { windows, old, next, then, becomesReadable } = replacing();
    windows.pressStarted('a');
    becomesReadable();
    expect(windows.iframe('a')).toBe(old.el);
    expect(then).not.toHaveBeenCalled();
    windows.pressDone('a');
    expect(windows.iframe('a')).toBe(next.el);
    expect(then).toHaveBeenCalledOnce();
  });

  it('doesn’t wait for ever on a press nothing answers, or a frame that never comes', () => {
    const pressed = replacing();
    pressed.windows.pressStarted('a');
    pressed.becomesReadable();
    vi.advanceTimersByTime(PRESS_WAIT);
    expect(pressed.windows.iframe('a')).toBe(pressed.next.el);
    const silent = replacing();
    vi.advanceTimersByTime(SWAP_WAIT);
    expect(silent.windows.iframe('a')).toBe(silent.next.el);
    expect(silent.windows.isReading('a')).toBe(false);
  });
});
