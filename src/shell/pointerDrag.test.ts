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

  it('ends, once, when what was pressed has gone from the page, which then hears nothing', () => {
    const { el, e } = press();
    document.body.append(el);
    const end = vi.fn();
    trackPointer(e, vi.fn(), end);
    const lost = (pointerId: number) =>
      document.dispatchEvent(Object.assign(new Event('lostpointercapture', { bubbles: true }), { pointerId }));
    lost(7);
    expect(end).not.toHaveBeenCalled();
    el.remove();
    lost(8);
    expect(end).not.toHaveBeenCalled();
    lost(7);
    lost(7);
    expect(end).toHaveBeenCalledOnce();
  });

  const pointerEvent = (type: string, init: { button?: number; buttons?: number }) =>
    Object.assign(new Event(type), { button: -1, buttons: 0, ...init });

  it('keeps the drag when another button is pressed, taking the pointer back when the browser takes it away', () => {
    const { el, e } = press();
    const move = vi.fn();
    const end = vi.fn();
    trackPointer(e, move, end);
    expect(el.setPointerCapture).toHaveBeenCalledTimes(1);
    el.dispatchEvent(pointerEvent('pointermove', { button: 2, buttons: 3 }));
    el.dispatchEvent(pointerEvent('lostpointercapture', { buttons: 1 }));
    expect(end).not.toHaveBeenCalled();
    expect(el.setPointerCapture).toHaveBeenCalledTimes(2);
    el.dispatchEvent(pointerEvent('pointermove', { buttons: 1 }));
    expect(move).toHaveBeenCalledTimes(2);
    el.dispatchEvent(pointerEvent('pointerup', { button: 0, buttons: 0 }));
    expect(end).toHaveBeenCalledOnce();
  });

  it('ends on a lost capture with no other button pressed, or with the first button up, or that cannot be taken back', () => {
    const lost = (buttons: number, other: boolean, backable = true) => {
      const { el, e } = press();
      const end = vi.fn();
      trackPointer(e, vi.fn(), end);
      if (other) el.dispatchEvent(pointerEvent('pointermove', { button: 2, buttons: 3 }));
      if (!backable)
        el.setPointerCapture = vi.fn(() => {
          throw new Error('not active');
        });
      el.dispatchEvent(pointerEvent('lostpointercapture', { buttons }));
      return end.mock.calls.length;
    };
    expect(lost(1, false)).toBe(1);
    expect(lost(0, true)).toBe(1);
    expect(lost(1, true, false)).toBe(1);
  });

  it('refuses a menu while it follows, and not after', () => {
    const { el, e } = press();
    trackPointer(e, vi.fn(), vi.fn());
    const during = new Event('contextmenu', { cancelable: true });
    window.dispatchEvent(during);
    expect(during.defaultPrevented).toBe(true);
    el.dispatchEvent(pointerEvent('pointerup', { button: 0 }));
    const after = new Event('contextmenu', { cancelable: true });
    window.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
  });
});
