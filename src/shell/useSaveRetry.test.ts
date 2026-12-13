// @vitest-environment happy-dom
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from './testRender.ts';
import { useSaveRetry } from './useSaveRetry.ts';

describe('useSaveRetry', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('comes due after a wait that doubles with each failure, and starts over once a save lands', () => {
    const { result, unmount } = renderHook(useSaveRetry);
    expect(result.current.due).toBe(0);
    act(() => result.current.failed());
    act(() => vi.advanceTimersByTime(1999));
    expect(result.current.due).toBe(0);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.due).toBe(1);
    act(() => result.current.failed());
    act(() => vi.advanceTimersByTime(3999));
    expect(result.current.due).toBe(1);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.due).toBe(2);
    act(() => result.current.landed());
    act(() => result.current.failed());
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.due).toBe(3);
    unmount();
  });

  it('leaves no timer behind when it is gone', () => {
    const { result, unmount } = renderHook(useSaveRetry);
    act(() => result.current.failed());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hands out the same functions on every render', () => {
    const { result, rerender, unmount } = renderHook(useSaveRetry);
    const { failed, landed } = result.current;
    rerender();
    expect(result.current.failed).toBe(failed);
    expect(result.current.landed).toBe(landed);
    unmount();
  });
});
