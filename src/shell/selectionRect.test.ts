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
    store.moved('f', 'e', rect(40), false);
    expect(store.get()).toMatchObject({ frameId: 'f', id: 'e', rect: rect(40) });
    store.measured('f', 'e', rect(10));
    expect(store.get()?.rect).toEqual(rect(10));
    expect(heard).toHaveBeenCalledTimes(3);
  });

  it('counts the moves the page says were scrolls, and no others', () => {
    const store = new SelectionRectStore();
    store.measured('f', 'e', rect(100));
    store.moved('f', 'e', rect(40), false);
    expect(store.get()?.scrolls).toBe(0);
    store.moved('f', 'e', rect(30), true);
    store.measured('f', 'e', rect(20));
    expect(store.get()?.scrolls).toBe(1);
    store.measured('f', 'other', rect(20));
    expect(store.get()?.scrolls).toBe(0);
  });

  it('takes no move but of the element measured, and tells nobody of the rest', () => {
    const store = new SelectionRectStore();
    const heard = vi.fn();
    store.subscribe(heard);
    store.moved('f', 'e', rect(40), true);
    expect(store.get()).toBeNull();
    store.measured('f', 'e', rect(100));
    heard.mockClear();
    store.moved('f', 'other', rect(40), true);
    store.moved('other', 'e', rect(40), true);
    store.moved('f', 'e', rect(100), true);
    expect(store.get()).toEqual({ frameId: 'f', id: 'e', rect: rect(100), scrolls: 0 });
    expect(heard).not.toHaveBeenCalled();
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
