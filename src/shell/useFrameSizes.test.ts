// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { FrameModel } from './board.ts';
import { snapshotStore } from './snapshotStore.ts';
import { renderHook } from './testRender.ts';
import { useFrameSizes } from './useFrameSizes.ts';
import { TRIAL_WAIT } from './windowTrials.ts';

const frames: FrameModel[] = [{ id: 'a', path: '/modal', device: 'Laptop', x: 0, y: 0 }];

describe('useFrameSizes', () => {
  it('draws a screen as tall as its device while a dialog is open over its page, but lays out by the page', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800 }));
    expect(result.current.sizes.a.height).toBe(300);
    expect(result.current.pageSizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({});
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800, layer: true }));
    expect(result.current.sizes.a.height).toBe(800);
    expect(result.current.pageSizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({ a: true });
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800 }));
    expect(result.current.sizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({});
  });

  it('draws a screen showing its last-seen snapshot at its page height, and as tall as the device again when the live page is back', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    act(() => result.current.pageMeasured('a', { height: 300, viewport: 800, layer: true }));
    expect(result.current.sizes.a.height).toBe(800);
    act(() => snapshotStore.setShowing('a', true));
    expect(result.current.sizes.a.height).toBe(300);
    expect(result.current.layered).toEqual({});
    act(() => snapshotStore.setShowing('a', false));
    expect(result.current.sizes.a.height).toBe(800);
  });

  const feed = (result: { current: ReturnType<typeof useFrameSizes> }, readings: [number, number][]) => {
    for (const [height, viewport] of readings) act(() => result.current.pageMeasured('a', { height, viewport }));
  };

  it('takes a page growing by itself for tied to its window only until its screen goes to the device height', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    // 439 over 200, then 765 over 439: ratio 1.36, which is a tie, once.
    feed(result, [
      [439, 200],
      [765, 439],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    // The screen goes to the device's 800; the page grows by its own step, 326 for 361.
    feed(result, [
      [765, 800],
      [1091, 800],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('page');
    expect(result.current.sizes.a.height).toBe(1091);
    // And is not taken for tied again.
    feed(result, [
      [1091, 1091],
      [1417, 1091],
      [1417, 1417],
      [1743, 1417],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('page');
  });

  it('keeps a page whose content follows the window at the device height, trial passed', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    feed(result, [
      [1340, 470],
      [2210, 1340],
      [2210, 800],
      [1670, 800],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    feed(result, [[1670, 800]]);
    expect(result.current.sizes.a).toBeUndefined();
  });

  it('follows a page again when nothing answers the trial in time', async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    feed(result, [
      [439, 200],
      [765, 439],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    act(() => vi.advanceTimersByTime(TRIAL_WAIT + 100));
    expect(result.current.heightSource(frames[0])).toBe('page');
    vi.useRealTimers();
  });

  /** A page sized to its window, as its screen is first sent to the device's height. */
  const answeredTrial = (result: { current: ReturnType<typeof useFrameSizes> }) => {
    feed(result, [
      [1409, 844],
      [1974, 1409],
      [1974, 844],
      [1409, 844],
    ]);
  };

  it('keeps a window-sized page at the device height while a status line beside it changes, step after step', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    answeredTrial(result);
    expect(result.current.heightSource(frames[0])).toBe('window');
    // The recorded readings of /h/winclock: the status block toggles 100 and 130 px every second, for good.
    for (let i = 0; i < 6; i++) {
      feed(result, [
        [1439, 844],
        [1409, 844],
      ]);
      expect(result.current.heightSource(frames[0])).toBe('window');
    }
  });

  it('takes a window-sized page whose reading at the new window height was still the old content for tied, as it answers', () => {
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    // Recorded at 5x: 1283 at 844, then the screen follows to 1283 and is read before the page has answered.
    feed(result, [
      [1283, 844],
      [1283, 1283],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('page');
    feed(result, [[1722, 1283]]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    feed(result, [
      [1722, 844],
      [1283, 844],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('window');
  });

  it('does not give a page up for good because nothing answered its trial in time', () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useFrameSizes(null, frames, () => {}));
    feed(result, [
      [1283, 844],
      [1283, 1283],
      [1722, 1283],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    act(() => vi.advanceTimersByTime(TRIAL_WAIT + 100));
    expect(result.current.heightSource(frames[0])).toBe('page');
    // The page answers after all, a slow machine later: the next time it moves with the window it is tried again, and stays.
    feed(result, [
      [1722, 1722],
      [2161, 1722],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    feed(result, [
      [2161, 844],
      [1283, 844],
    ]);
    act(() => vi.advanceTimersByTime(TRIAL_WAIT + 100));
    expect(result.current.heightSource(frames[0])).toBe('window');
    vi.useRealTimers();
  });

  it('takes back a verdict kept from an earlier visit only when the page does not answer a new window size', () => {
    vi.useFakeTimers();
    localStorage.setItem('canvas:fits:v2:kept', JSON.stringify({ a: { path: '/modal', height: null } }));
    const { result } = renderHook(() => useFrameSizes('kept', frames, () => {}));
    expect(result.current.heightSource(frames[0])).toBe('window');
    // Changes at a window size that stands still say nothing.
    feed(result, [
      [1670, 800],
      [1700, 800],
      [1670, 800],
    ]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    // The window moves and the content doesn't: after the time the page had, it is followed.
    feed(result, [[1670, 1000]]);
    expect(result.current.heightSource(frames[0])).toBe('window');
    act(() => vi.advanceTimersByTime(TRIAL_WAIT + 100));
    expect(result.current.heightSource(frames[0])).toBe('page');
    localStorage.clear();
    vi.useRealTimers();
  });

  it('keeps a verdict kept from an earlier visit when the page answers a new window size', () => {
    vi.useFakeTimers();
    localStorage.setItem('canvas:fits:v2:kept2', JSON.stringify({ a: { path: '/modal', height: null } }));
    const { result } = renderHook(() => useFrameSizes('kept2', frames, () => {}));
    feed(result, [
      [1670, 800],
      [1670, 1000],
      [1870, 1000],
    ]);
    act(() => vi.advanceTimersByTime(TRIAL_WAIT + 100));
    expect(result.current.heightSource(frames[0])).toBe('window');
    localStorage.clear();
    vi.useRealTimers();
  });
});
