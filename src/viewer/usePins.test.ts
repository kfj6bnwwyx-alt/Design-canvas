// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { type PublishedBoard, parsePublished } from '../model/publishedBoard.ts';
import type { View } from '../model/viewport.ts';
import { PinRectStore } from '../shell/pins.ts';
import { renderHook } from '../shell/testRender.ts';
import { usePins } from './usePins.ts';

const published = parsePublished({
  version: 1,
  title: 'Board',
  publishedAt: '2026-12-01T12:00:00Z',
  board: { version: 2, frames: [{ id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 }], notes: [], connectors: [] },
  sources: { f_one: { kind: 'none', why: 'Gone.' } },
  threads: [
    {
      id: 't_one',
      anchor: { kind: 'screen', page: '/', offset: { x: 0.5, y: 0.5 } },
      resolved: false,
      createdAt: '2026-12-01T09:00:00Z',
      messages: [
        { id: 'm_one', author: { kind: 'person', name: 'Ana' }, body: 'Here?', createdAt: '2026-12-01T09:00:00Z' },
      ],
    },
  ],
  pins: [{ thread: 't_one', screen: 'f_one', x: 100, y: 100 }],
}) as PublishedBoard;

describe('usePins', () => {
  it('brings a thread’s pin into view when the thread is picked, and not again as the person moves away', () => {
    const area = document.createElement('main');
    area.getBoundingClientRect = () => new DOMRect(0, 0, 800, 600);
    const viewport = { current: area };
    const pinRects = new PinRectStore();
    const numbers = new Map([['t_one', 1]]);
    const pages = {};
    // The board moved far from the pin.
    const away: View = { x: -5000, y: -5000, z: 1 };
    const animateTo = vi.fn();
    let thread: string | null = null;
    // A camera that is a new object on every render, as the board's is.
    const view = renderHook(() =>
      usePins({ published, numbers, pages, pinRects, thread, camera: { getView: () => away, animateTo }, viewport }),
    );
    expect(animateTo).not.toHaveBeenCalled();

    thread = 't_one';
    view.rerender();
    expect(animateTo).toHaveBeenCalledOnce();

    // The person scrolls the pin out of view, and the board draws again: it stays where they put it.
    view.rerender();
    view.rerender();
    expect(animateTo).toHaveBeenCalledOnce();
    view.unmount();
  });
});
