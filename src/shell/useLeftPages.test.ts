// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from './testRender.ts';
import { useLeftPages } from './useLeftPages.ts';

describe('useLeftPages', () => {
  it('tells of each screen whose page is gone, once, so nothing is taken to be open in it', () => {
    const left = vi.fn();
    let connected: Record<string, boolean> = { a: true, b: true };
    const hook = renderHook(() => useLeftPages(connected, left));
    expect(left).not.toHaveBeenCalled();
    connected = { a: true, b: false };
    hook.rerender();
    expect(left).toHaveBeenCalledExactlyOnceWith('b');
    hook.rerender();
    expect(left).toHaveBeenCalledTimes(1);
    hook.unmount();
  });
});

it('tells of a screen again once it has left the board and come back', () => {
  const left = vi.fn();
  let connected: Record<string, boolean> = { a: false };
  const hook = renderHook(() => useLeftPages(connected, left));
  connected = {};
  hook.rerender();
  connected = { a: false };
  hook.rerender();
  expect(left.mock.calls).toEqual([['a'], ['a']]);
  hook.unmount();
});
