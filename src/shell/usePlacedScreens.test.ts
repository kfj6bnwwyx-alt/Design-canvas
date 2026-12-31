// @vitest-environment happy-dom
import { act } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { newScreens } from '../model/boardArrange.ts';
import type { Size } from '../model/viewport.ts';
import { renderHook } from './testRender.ts';
import { usePlacedScreens } from './usePlacedScreens.ts';

const pages = [
  { path: '/a', device: 'Laptop' },
  { path: '/b', device: 'Laptop' },
];

/** `remembered` false is a board opened from its file: laid out, but nothing remembers placing it. */
function setup(remembered = true) {
  let board: Board = { frames: [], notes: [], connectors: [] };
  let sizes: Record<string, Size> = {};
  const glide = vi.fn();
  const change = (edit: (b: Board) => Board) => {
    board = edit(board);
  };
  const hook = renderHook(() => usePlacedScreens(board, sizes, change, glide));
  const rerender = () => hook.rerender();
  return {
    glide,
    board: () => board,
    api: () => hook.result.current,
    place() {
      const frames = newScreens(board, sizes, pages);
      board = { ...board, frames };
      if (remembered) act(() => hook.result.current.trackGrid(frames, sizes, { by: 'page' }));
      rerender();
      return frames;
    },
    measured(id: string, height: number) {
      sizes = { ...sizes, [id]: { width: 1280, height } };
      rerender();
      rerender();
    },
    edit(change: (f: FrameModel) => FrameModel) {
      board = { ...board, frames: board.frames.map(change) };
      rerender();
    },
  };
}

describe('usePlacedScreens', () => {
  it('lays out screens it was told of when a page turns out taller, and says so', () => {
    const s = setup();
    const [a, b] = s.place();
    expect(s.api().moved).toBeNull();
    s.measured(a.id, 2000);
    const now = s.board().frames;
    expect(now[1].y).toBeGreaterThanOrEqual(a.y + 2000);
    expect(s.api().moved?.moves).toEqual([{ id: b.id, from: { x: b.x, y: b.y }, to: { x: now[1].x, y: now[1].y } }]);
    expect(s.glide).toHaveBeenCalledTimes(1);
  });

  it('moves nothing on a board it was not told about, whatever its pages measure', () => {
    const s = setup(false);
    const [a, b] = s.place();
    s.measured(a.id, 2000);
    expect(s.board().frames[1].y).toBe(b.y);
    expect(s.api().moved).toBeNull();
  });

  it('leaves screens alone once one was moved', () => {
    const s = setup();
    const [a, b] = s.place();
    s.edit((f) => (f.id === b.id ? { ...f, x: f.x + 5 } : f));
    s.measured(a.id, 2000);
    expect(s.board().frames[1].y).toBe(b.y);
    expect(s.api().moved).toBeNull();
  });
});
