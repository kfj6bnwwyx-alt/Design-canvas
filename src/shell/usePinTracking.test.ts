// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Inspectors } from './bridge.ts';
import { renderHook } from './testRender.ts';
import { usePinTracking } from './usePinTracking.ts';

describe('usePinTracking', () => {
  it('tells a swapped snapshot its pins again, keeping the boxes drawn until it reports', () => {
    const send = vi.fn();
    const props = {
      frames: [{ id: 'a', path: '/', device: 'Mobile', x: 0, y: 0 }],
      connected: { a: true },
      reading: { a: true },
      threads: [],
      connectors: [],
      openId: null,
      inspectors: { send } as unknown as Inspectors,
    };
    const { result, unmount } = renderHook(() => usePinTracking(props));
    expect(send).toHaveBeenCalledTimes(1);
    const rects = { t: { rect: { x: 1, y: 2, width: 3, height: 4 }, moved: false } };
    result.current.pinRects.set('a', rects);
    act(() => result.current.followAgain('a'));
    expect(result.current.pinRects.get().a).toBe(rects);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send).toHaveBeenLastCalledWith('a', { type: 'track-pins', pins: [] });
    unmount();
  });
});
