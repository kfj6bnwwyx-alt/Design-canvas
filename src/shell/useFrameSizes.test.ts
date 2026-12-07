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
});
