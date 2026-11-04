// @vitest-environment happy-dom
import { act, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from './testRender.ts';
import { useChanges } from './useChanges.ts';

const counter = () =>
  renderHook(() => {
    const [count, setCount] = useState(0);
    return { count, setCount, ...useChanges(count, setCount) };
  });

describe('useChanges', () => {
  it('builds each change on the last, even in one tick, ahead of the render', () => {
    const { result } = counter();
    act(() => {
      result.current.change((n) => n + 1);
      expect(result.current.latest.current).toBe(1);
      result.current.change((n) => n * 10);
      expect(result.current.latest.current).toBe(10);
      expect(result.current.count).toBe(0);
    });
    expect(result.current.count).toBe(10);
  });

  it('follows a value set from outside, once rendered', () => {
    const { result } = counter();
    act(() => result.current.setCount(5));
    expect(result.current.latest.current).toBe(5);
    act(() => result.current.change((n) => n + 1));
    expect(result.current.count).toBe(6);
  });

  it('keeps the same change function across renders, so effects can depend on it', () => {
    const { result, rerender } = counter();
    const first = result.current.change;
    rerender();
    expect(result.current.change).toBe(first);
  });

  it('hands every change to the setter', () => {
    const set = vi.fn();
    const { result } = renderHook(() => useChanges<number>(1, set));
    act(() => result.current.change((n) => n + 1));
    expect(set).toHaveBeenCalledExactlyOnceWith(2);
  });
});
