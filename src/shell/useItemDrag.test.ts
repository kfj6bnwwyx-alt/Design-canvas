// @vitest-environment happy-dom
import type { PointerEvent } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Board } from '../model/board.ts';
import { renderHook } from './testRender.ts';
import { useItemDrag } from './useItemDrag.ts';

// A drag is let go by the pointer: up, cancelled, or its capture lost. A release past the edge of the window (below the
// browser's window, say) never reaches the page as a pointerup, but the pointer is captured, so the browser says
// `lostpointercapture` instead, and the move has to land then: one change on release, whichever way it ends.

const board = { frames: [], notes: [], connectors: [] } as Board;
const item = { kind: 'note' as const, id: 'n1' };

function setup() {
  const onMove = vi.fn();
  const onClick = vi.fn();
  const target = document.createElement('div');
  target.setPointerCapture = vi.fn();
  target.hasPointerCapture = vi.fn(() => true);
  target.releasePointerCapture = vi.fn();
  const viewport = { current: document.createElement('div') };
  const { result, unmount } = renderHook(() =>
    useItemDrag({
      board,
      view: { x: 0, y: 0, z: 1 },
      viewport,
      canPan: false,
      onSelect: vi.fn(),
      onMove,
      onClick,
      onFrameHeight: vi.fn(),
      onDocWidth: vi.fn(),
    }),
  );
  const press = { button: 0, altKey: false, target, currentTarget: target, pointerId: 4, clientX: 100, clientY: 100 };
  const noop = () => {};
  result.current.dragItem(
    { ...press, stopPropagation: noop, preventDefault: noop } as unknown as PointerEvent<HTMLElement>,
    item,
    {
      x: 10,
      y: 20,
    },
  );
  const dispatch = (type: string, init: Record<string, number> = {}) =>
    target.dispatchEvent(Object.assign(new Event(type), { button: -1, buttons: 0, ...init }));
  return { onMove, onClick, dispatch, unmount };
}

describe('letting go of a dragged thing', () => {
  it('lands the move when the pointer is let go', () => {
    const { onMove, dispatch, unmount } = setup();
    dispatch('pointermove', { clientX: 160, clientY: 140, buttons: 1 });
    dispatch('pointerup', { clientX: 160, clientY: 140 });
    expect(onMove).toHaveBeenCalledExactlyOnceWith(item, 70, 60, false);
    unmount();
  });

  it('lands the move when the pointer is released past the window and only its capture is lost', () => {
    const { onMove, dispatch, unmount } = setup();
    // Well below any window: no pointerup comes from there, and the browser takes the capture away instead.
    dispatch('pointermove', { clientX: 160, clientY: 5000, buttons: 1 });
    dispatch('lostpointercapture');
    expect(onMove).toHaveBeenCalledExactlyOnceWith(item, 70, 4920, false);
    unmount();
  });

  it('lands the move at the last place the pointer was when the browser cancels the pointer', () => {
    const { onMove, dispatch, unmount } = setup();
    dispatch('pointermove', { clientX: 130, clientY: 90, buttons: 1 });
    dispatch('pointercancel');
    expect(onMove).toHaveBeenCalledExactlyOnceWith(item, 40, 10, false);
    unmount();
  });

  it('moves nothing when a press is lost before the pointer went past a click', () => {
    const { onMove, dispatch, unmount } = setup();
    dispatch('pointermove', { clientX: 101, clientY: 100, buttons: 1 });
    dispatch('lostpointercapture');
    expect(onMove).not.toHaveBeenCalled();
    unmount();
  });

  it('is let go once: a second ending changes nothing more', () => {
    const { onMove, dispatch, unmount } = setup();
    dispatch('pointermove', { clientX: 160, clientY: 140, buttons: 1 });
    dispatch('lostpointercapture');
    dispatch('pointerup');
    dispatch('pointercancel');
    expect(onMove).toHaveBeenCalledOnce();
    unmount();
  });
});

describe('a press that is let go where it was made', () => {
  it('is a click, a wobble included', () => {
    const { onClick, dispatch, unmount } = setup();
    dispatch('pointermove', { clientX: 101, clientY: 100, buttons: 1 });
    dispatch('pointerup', { clientX: 101, clientY: 100 });
    expect(onClick).toHaveBeenCalledExactlyOnceWith(item);
    unmount();
  });

  it('is not one after a drag, or when the press is taken away', () => {
    const dragged = setup();
    dragged.dispatch('pointermove', { clientX: 160, clientY: 140, buttons: 1 });
    dragged.dispatch('pointerup', { clientX: 160, clientY: 140 });
    expect(dragged.onClick).not.toHaveBeenCalled();
    dragged.unmount();
    const lost = setup();
    lost.dispatch('pointercancel');
    expect(lost.onClick).not.toHaveBeenCalled();
    lost.unmount();
  });
});
