import { describe, expect, it, vi } from 'vitest';
import type { Selection } from './selection.ts';
import { SelectionRectStore, withRect } from './selectionRect.ts';

const rect = (y: number, height = 20) => ({ x: 10, y, width: 50, height });

describe('SelectionRectStore', () => {
  it('holds the newest box of the picked element, from its snapshot or from a move', () => {
    const store = new SelectionRectStore();
    const heard = vi.fn();
    store.subscribe(heard);
    store.measured('f', 'e', rect(100));
    store.moved('f', 'e', rect(40));
    expect(store.get()).toMatchObject({ frameId: 'f', id: 'e', rect: rect(40) });
    store.measured('f', 'e', rect(10));
    expect(store.get()?.rect).toEqual(rect(10));
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('counts a move that the element didn’t size itself for, as a scroll of its page', () => {
    const store = new SelectionRectStore();
    store.measured('f', 'e', rect(100));
    store.moved('f', 'e', rect(40));
    expect(store.get()?.scrolls).toBe(1);
    store.moved('f', 'e', rect(40, 30));
    store.measured('f', 'e', rect(20, 30));
    expect(store.get()?.scrolls).toBe(1);
  });
});

describe('withRect', () => {
  const sel = { kind: 'element', frameId: 'f', el: { id: 'e', rect: rect(100) } } as unknown as Selection;
  const live = { frameId: 'f', id: 'e', rect: rect(40), scrolls: 1 };

  it('puts the picked element where it is now', () => {
    expect(withRect(sel, live)).toMatchObject({ el: { id: 'e', rect: rect(40) } });
  });

  it('leaves any other selection alone', () => {
    expect(withRect(sel, null)).toBe(sel);
    expect(withRect(sel, { ...live, id: 'other' })).toBe(sel);
    expect(withRect(sel, { ...live, frameId: 'other' })).toBe(sel);
    expect(withRect(null, live)).toBeNull();
    const screen = { kind: 'frame', id: 'f' } as Selection;
    expect(withRect(screen, live)).toBe(screen);
    const snapshot = { ...sel, snapshot: true } as Selection;
    expect(withRect(snapshot, live)).toBe(snapshot);
  });
});
