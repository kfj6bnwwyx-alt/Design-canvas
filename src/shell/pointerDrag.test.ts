// @vitest-environment happy-dom
import type { PointerEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { trackPointer } from './pointerDrag.ts';

function press() {
  const el = document.createElement('div');
  el.setPointerCapture = vi.fn();
  el.hasPointerCapture = vi.fn(() => true);
  el.releasePointerCapture = vi.fn();
  return { el, e: { currentTarget: el, pointerId: 7 } as unknown as PointerEvent<Element> };
}

describe('trackPointer', () => {
  it('follows moves until the pointer is let go', () => {
    const { el, e } = press();
    const move = vi.fn();
    const end = vi.fn();
    trackPointer(e, move, end);
    el.dispatchEvent(new Event('pointermove'));
    el.dispatchEvent(new Event('pointerup'));
    el.dispatchEvent(new Event('pointermove'));
    expect(move).toHaveBeenCalledOnce();
    expect(end).toHaveBeenCalledOnce();
  });

  it('stops without ending when cancelled, and lets go of the pointer', () => {
    const { el, e } = press();
    const move = vi.fn();
    const end = vi.fn();
    const stop = trackPointer(e, move, end);
    stop();
    el.dispatchEvent(new Event('pointermove'));
    el.dispatchEvent(new Event('lostpointercapture'));
    expect(move).not.toHaveBeenCalled();
    expect(end).not.toHaveBeenCalled();
    expect(el.releasePointerCapture).toHaveBeenCalledWith(7);
  });
});
