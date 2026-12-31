import { describe, expect, it, vi } from 'vitest';
import type { View } from '../model/viewport.ts';
import { takeBrowserScroll } from './browserScroll.ts';

describe('takeBrowserScroll', () => {
  it('makes the scroll a move of the camera and puts the stage back', () => {
    const stage = { scrollLeft: 30, scrollTop: 200 };
    let view: View = { x: 10, y: 20, z: 2 };
    takeBrowserScroll(stage, false, (update) => {
      view = update(view);
    });
    expect(stage).toEqual({ scrollLeft: 0, scrollTop: 0 });
    expect(view).toEqual({ x: -20, y: -180, z: 2 });
  });

  it('only puts the stage back while the camera is heading somewhere', () => {
    const stage = { scrollLeft: 0, scrollTop: 200 };
    const pan = vi.fn();
    takeBrowserScroll(stage, true, pan);
    expect(stage.scrollTop).toBe(0);
    expect(pan).not.toHaveBeenCalled();
  });

  it('does nothing where nothing was scrolled, as when it hears its own putting back', () => {
    const pan = vi.fn();
    takeBrowserScroll({ scrollLeft: 0, scrollTop: 0 }, false, pan);
    expect(pan).not.toHaveBeenCalled();
  });
});
