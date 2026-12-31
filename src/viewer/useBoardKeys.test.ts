// @vitest-environment happy-dom
import { useLayoutEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '../shell/testRender.ts';
import { useBoardKeys } from './useBoardKeys.ts';

describe('useBoardKeys', () => {
  it('hears a key pressed as soon as the board is in the page, before it has settled', () => {
    const run = { current: vi.fn(() => true) };
    const view = renderHook(() => {
      useBoardKeys(run);
      // What was drawn can be seen and pressed at from here on, which is before React runs a plain effect.
      useLayoutEffect(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
      }, []);
    });
    expect(run.current).toHaveBeenCalledWith('step-through');
    view.unmount();
  });
});
