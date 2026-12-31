// @vitest-environment happy-dom
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CanvasItem } from '../model/board.ts';
import { ContextMenu } from './ContextMenu.tsx';
import type { MenuEntry } from './contextMenu.ts';
import { render, renderHook } from './testRender.ts';
import { useContextMenu } from './useContextMenu.ts';
import type { ViewStore } from './viewStore.ts';

const store = { subscribe: () => () => {} } as unknown as ViewStore;
const entries = (): MenuEntry[] => [
  { kind: 'item', label: 'Duplicate', run: vi.fn() },
  { kind: 'item', label: 'Delete', danger: true, run: vi.fn() },
];

function menuOf(fromScreen: boolean, onTakeUp = vi.fn()) {
  const view = render(
    createElement(ContextMenu, {
      at: { x: 10, y: 10 },
      label: 'Screen',
      entries: entries(),
      store,
      fromScreen,
      byKey: false,
      onClose: vi.fn(),
      onTakeUp,
    }),
  );
  const row = (name: string) =>
    [...view.host.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')].find((b) => b.textContent === name);
  return { view, row, onTakeUp };
}

const press = (el: Element, type: string, init: Record<string, unknown> = {}) => {
  const e = new (type.startsWith('key') ? KeyboardEvent : MouseEvent)(type, {
    bubbles: true,
    cancelable: true,
    ...init,
  });
  el.dispatchEvent(e);
  return e;
};

describe("a menu a screen opened, before it's taken up", () => {
  let unmount = () => {};
  afterEach(() => unmount());

  it("keeps focus where it was on a press on it: a click that doesn't count can't take it from the page", () => {
    const { view, row } = menuOf(true);
    unmount = view.unmount;
    for (const name of ['Delete', 'Duplicate'])
      expect(press(row(name) as Element, 'mousedown').defaultPrevented).toBe(true);
  });

  it("lets no key on it reach the board's shortcuts", () => {
    const { view, row } = menuOf(true);
    unmount = view.unmount;
    const board = vi.fn();
    window.addEventListener('keydown', board);
    for (const key of ['Backspace', 'Delete', 'Enter', 'd']) press(row('Delete') as Element, 'keydown', { key });
    window.removeEventListener('keydown', board);
    expect(board).not.toHaveBeenCalled();
  });

  it("doesn't take up a menu the shell opened any differently: presses focus as they always did", () => {
    const { view, row } = menuOf(false);
    unmount = view.unmount;
    expect(press(row('Duplicate') as Element, 'mousedown').defaultPrevented).toBe(false);
  });
});

describe('opening the menu', () => {
  const frame: CanvasItem = { kind: 'frame', id: 'f1' };

  it('selects what it is for when the shell opens it, but not when a screen does, until it is taken up', () => {
    const select = vi.fn();
    const note: CanvasItem = { kind: 'note', id: 'n' };
    const { result } = renderHook(() => useContextMenu(select, note, vi.fn()));
    act(() => result.current.openMenu({ item: frame, x: 0, y: 0 }));
    expect(select).toHaveBeenLastCalledWith(frame);
    select.mockClear();
    act(() => result.current.openMenu({ item: frame, x: 0, y: 0, fromScreen: true }));
    expect(select).not.toHaveBeenCalled();
    expect(result.current.menu?.before).toEqual(note);
    act(() => result.current.takeUpMenu());
    expect(select).toHaveBeenLastCalledWith(frame);
  });

  it('ends a glide of the board where it is, whoever asks, or its next frame would close the menu', () => {
    const stop = vi.fn();
    const { result } = renderHook(() => useContextMenu(vi.fn(), null, stop));
    act(() => result.current.openMenu({ item: frame, x: 0, y: 0 }));
    act(() => result.current.openMenu({ item: null, x: 0, y: 0, fromScreen: true }));
    expect(stop).toHaveBeenCalledTimes(2);
  });
});
