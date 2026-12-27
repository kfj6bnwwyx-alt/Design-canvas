import { describe, expect, it, vi } from 'vitest';
import type { InspectorMessage } from '../shared/protocol.ts';
import { handleScreenMessage, heldWhileStepping, pagePointOnStage, type ScreenHandlers } from './screenMessages.ts';
import { snapshot } from './testSnapshot.ts';

const handlers = (): ScreenHandlers => ({
  ready: vi.fn(),
  selected: vi.fn(),
  measured: vi.fn(),
  deselected: vi.fn(),
  pointerOver: vi.fn(),
  commentAt: vi.fn(),
  pinRects: vi.fn(),
  wheel: vi.fn(),
  wheelKept: vi.fn(),
  panBy: vi.fn(),
  panKey: vi.fn(),
  key: vi.fn(),
});

describe('handleScreenMessage', () => {
  it('hands each message to what deals with it', () => {
    const on = handlers();
    const el = snapshot();
    const send = (msg: InspectorMessage) => handleScreenMessage('f_a', msg, on);
    send({ type: 'ready', url: 'https://x.test/', title: 'X' });
    send({ type: 'navigated', url: 'https://x.test/b', title: 'X' });
    send({ type: 'selected', element: el });
    send({ type: 'comment-at', x: 5, y: 6, element: null });
    send({ type: 'wheel', wheel: { dx: 0, dy: 10, zoom: false }, x: 1, y: 2 });
    send({ type: 'pan-key', down: true });
    send({ type: 'pointer-over', page: true, selection: false });
    send({ type: 'wheel-kept' });
    expect(on.wheelKept).toHaveBeenCalledWith('f_a');
    expect(on.ready).toHaveBeenCalledTimes(2);
    expect(on.selected).toHaveBeenCalledWith('f_a', el);
    expect(on.commentAt).toHaveBeenCalledWith('f_a', { x: 5, y: 6 }, null);
    expect(on.wheel).toHaveBeenCalledWith('f_a', { dx: 0, dy: 10, zoom: false }, 1, 2);
    expect(on.panKey).toHaveBeenCalledWith(true);
    expect(on.pointerOver).toHaveBeenCalledWith('f_a', true);
  });

  it('runs a forwarded key as the board’s, and ignores one the board has no use for or a page may not send', () => {
    const on = handlers();
    handleScreenMessage('f_a', { type: 'shortcut', action: 'deselect' }, on);
    handleScreenMessage('f_a', { type: 'shortcut', action: 'tool-interact' }, on);
    handleScreenMessage('f_a', { type: 'shortcut', action: 'tool-comment' }, on);
    handleScreenMessage('f_a', { type: 'shortcut', action: 'undo' }, on);
    handleScreenMessage('f_a', { type: 'shortcut', action: 'zoom-in' }, on);
    expect(on.key).toHaveBeenNthCalledWith(1, 'leave');
    expect(on.key).toHaveBeenNthCalledWith(2, 'zoom-in');
    expect(on.key).toHaveBeenCalledTimes(2);
  });
});

describe('a selection measured again', () => {
  it('is no new pick: a page that resized only updates what the panel shows', () => {
    const on = handlers();
    const el = snapshot();
    handleScreenMessage('f_a', { type: 'selected', element: el, again: true }, on);
    expect(on.measured).toHaveBeenCalledExactlyOnceWith('f_a', el);
    expect(on.selected).not.toHaveBeenCalled();
  });
});

describe('pagePointOnStage', () => {
  it('puts a page point at the frame’s corner plus the point at the zoom', () => {
    expect(pagePointOnStage({ left: 300, top: 200 }, { left: 0, top: 44 }, { x: 100, y: 50 }, 0.5)).toEqual({
      x: 350,
      y: 181,
    });
  });
});

describe('heldWhileStepping', () => {
  const held = (msg: InspectorMessage) => heldWhileStepping(msg, 'f_a', null);

  it('holds back what would open something or move the board', () => {
    const element = snapshot();
    expect(held({ type: 'selected', element })).toBe(true);
    expect(held({ type: 'comment-at', x: 1, y: 2, element: null })).toBe(true);
    expect(held({ type: 'wheel', wheel: { dx: 0, dy: 1, zoom: false }, x: 1, y: 2 })).toBe(true);
    expect(held({ type: 'pan-by', dx: 0, dy: 1 })).toBe(true);
  });

  it('hears a pick in the screen that has the picked element, which walking it sends, and in no other', () => {
    const msg: InspectorMessage = { type: 'selected', element: snapshot() };
    expect(heldWhileStepping(msg, 'f_a', 'f_a')).toBe(false);
    expect(heldWhileStepping(msg, 'f_b', 'f_a')).toBe(true);
    expect(heldWhileStepping(msg, 'f_a', null)).toBe(true);
    // Nothing else of that screen's is let through with it.
    expect(heldWhileStepping({ type: 'pan-by', dx: 0, dy: 1 }, 'f_a', 'f_a')).toBe(true);
    expect(heldWhileStepping({ type: 'comment-at', x: 1, y: 2, element: null }, 'f_a', 'f_a')).toBe(true);
  });

  it('hears the rest, a picked element measured again included', () => {
    expect(held({ type: 'selected', element: snapshot(), again: true })).toBe(false);
    expect(held({ type: 'ready', url: 'https://x.test/', title: 'X' })).toBe(false);
    expect(held({ type: 'deselected' })).toBe(false);
  });
});
