import { describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel } from './board.ts';
import { itemDragStore, movedBetween, movedOnBoard } from './itemDrag.ts';

const frame = (id: string, x: number, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Laptop',
  x,
  y: 0,
  ...more,
});
const board: Board = {
  frames: [frame('a', 0, { sizeSet: 's' }), frame('b', 2000, { sizeSet: 's' }), frame('c', 5000)],
  notes: [{ id: 'n', x: 10, y: 10, runs: [] }],
  docs: [{ id: 'd', x: 0, y: 900, slug: 'plan', width: 400 }],
  connectors: [],
};

describe('movedOnBoard', () => {
  it('moves a screen with its size set, or alone', () => {
    const together = movedOnBoard(board, { item: { kind: 'frame', id: 'a' }, x: 100, y: 50 });
    expect(together.frames.map((f) => [f.x, f.y])).toEqual([
      [100, 50],
      [2100, 50],
      [5000, 0],
    ]);
    const alone = movedOnBoard(board, { item: { kind: 'frame', id: 'a' }, x: 100, y: 50, alone: true });
    expect(alone.frames[1].x).toBe(2000);
  });

  it('moves notes and document cards, and leaves a line where it is', () => {
    expect(movedOnBoard(board, { item: { kind: 'note', id: 'n' }, x: 1, y: 2 }).notes[0]).toMatchObject({ x: 1, y: 2 });
    expect(movedOnBoard(board, { item: { kind: 'doc', id: 'd' }, x: 3, y: 4 }).docs?.[0]).toMatchObject({ x: 3, y: 4 });
    expect(movedOnBoard(board, { item: { kind: 'connector', id: 'x' }, x: 3, y: 4 })).toBe(board);
  });
});

describe('movedBetween', () => {
  it('says where everything that moved is now, and nothing else', () => {
    const after = movedOnBoard(board, { item: { kind: 'frame', id: 'b' }, x: 2010, y: 5 });
    expect(movedBetween(board, after)).toEqual({ a: { x: 10, y: 5 }, b: { x: 2010, y: 5 } });
  });
});

describe('itemDragStore', () => {
  it('draws the board with the dragged thing where it is, and as it is once the drag ends', () => {
    const drag = itemDragStore();
    const heard = vi.fn();
    drag.subscribe(heard);
    expect(drag.shown(board)).toBe(board);
    drag.move(board, { item: { kind: 'note', id: 'n' }, x: 40, y: 60 });
    expect(drag.shown(board).notes[0]).toMatchObject({ x: 40, y: 60 });
    expect(drag.placed('n')).toEqual({ x: 40, y: 60 });
    expect(drag.placed('a')).toBeNull();
    drag.end();
    expect(drag.shown(board)).toBe(board);
    expect(drag.placed('n')).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('draws a board that already has the move the same, so committing before the drag ends shows nothing twice', () => {
    const drag = itemDragStore();
    const moving = { item: { kind: 'frame' as const, id: 'a' }, x: 300, y: 0 };
    drag.move(board, moving);
    const committed = movedOnBoard(board, moving);
    expect(drag.shown(committed).frames.map((f) => f.x)).toEqual([300, 2300, 5000]);
  });
});
