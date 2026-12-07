// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import { renderHook } from './testRender.ts';
import { useFrameSizes } from './useFrameSizes.ts';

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
});
