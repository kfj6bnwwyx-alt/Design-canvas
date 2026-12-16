// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from './testRender.ts';
import { useRefreshOnTheme } from './useRefreshOnTheme.ts';

describe('useRefreshOnTheme', () => {
  it('reads again when the theme changes, and not when it first shows or when something else renders', () => {
    const refresh = vi.fn();
    let choice: string | null = null;
    const hook = renderHook(() => useRefreshOnTheme(refresh, choice));
    expect(refresh).not.toHaveBeenCalled();
    hook.rerender();
    expect(refresh).not.toHaveBeenCalled();
    choice = 'dark';
    hook.rerender();
    expect(refresh).toHaveBeenCalledTimes(1);
    choice = null;
    hook.rerender();
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
