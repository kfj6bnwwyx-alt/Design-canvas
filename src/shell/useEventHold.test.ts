// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from './testRender.ts';
import { useEventHold } from './useEventHold.ts';

describe('useEventHold', () => {
  it('is one hold for the life of the component, however often it renders', () => {
    const hook = renderHook(() => useEventHold<number>(() => {}));
    const first = hook.result.current;
    hook.rerender();
    hook.rerender();
    expect(hook.result.current).toBe(first);
    hook.unmount();
  });

  it('hands events to the latest apply', () => {
    const first = vi.fn();
    const second = vi.fn();
    let apply = first;
    const hook = renderHook(() => useEventHold<number>(apply));
    apply = second;
    hook.rerender();
    hook.result.current.event(1);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledWith(1);
    hook.unmount();
  });
});
