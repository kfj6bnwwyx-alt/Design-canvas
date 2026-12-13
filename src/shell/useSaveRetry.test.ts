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
    act(() => result.current.failed(true));
    act(() => vi.advanceTimersByTime(1999));
    expect(result.current.due).toBe(0);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.due).toBe(1);
    act(() => result.current.failed(true));
    act(() => vi.advanceTimersByTime(3999));
    expect(result.current.due).toBe(1);
    act(() => vi.advanceTimersByTime(1));
    expect(result.current.due).toBe(2);
    act(() => result.current.landed());
    act(() => result.current.failed(true));
    act(() => vi.advanceTimersByTime(2000));
    expect(result.current.due).toBe(3);
    unmount();
  });

  it('counts the failures in a row, remembers whether the board was held, and starts over once a save lands', () => {
    const { result, unmount } = renderHook(useSaveRetry);
    expect(result.current.streak).toEqual({ failures: 0, held: false });
    act(() => result.current.failed(true));
    act(() => result.current.failed(false));
    expect(result.current.streak).toEqual({ failures: 2, held: false });
    act(() => result.current.landed());
    expect(result.current.streak).toEqual({ failures: 0, held: false });
    unmount();
  });

  it('leaves no timer behind when it is gone', () => {
    const { result, unmount } = renderHook(useSaveRetry);
    act(() => result.current.failed(true));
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
