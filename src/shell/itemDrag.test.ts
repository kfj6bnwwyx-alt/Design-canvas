import { describe, expect, it, vi } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { itemDragStore, movedBetween, movedOnBoard, sizedOnBoard, sizesWithout } from './itemDrag.ts';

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

describe('sizedOnBoard and sizesWithout', () => {
  it("sets a screen's height or a card's width", () => {
    expect(sizedOnBoard(board, { item: { kind: 'frame', id: 'c' }, size: 700 }).frames[2].height).toBe(700);
    expect(sizedOnBoard(board, { item: { kind: 'doc', id: 'd' }, size: 520 }).docs?.[0].width).toBe(520);
  });

  it('drops the drawn size of a screen whose height is dragged, and keeps the same object otherwise', () => {
    const sizes = { a: { width: 1, height: 2 }, c: { width: 3, height: 4 } };
    expect(sizesWithout(sizes, [{ item: { kind: 'frame', id: 'c' }, size: 9 }])).toEqual({
      a: { width: 1, height: 2 },
    });
    expect(sizesWithout(sizes, [{ item: { kind: 'note', id: 'n' }, x: 0, y: 0 }])).toBe(sizes);
    // A name every object has is no screen's size.
    expect(sizesWithout(sizes, [{ item: { kind: 'frame', id: 'toString' }, size: 9 }])).toBe(sizes);
  });
});

describe('itemDragStore', () => {
  const note = (x: number) => ({ item: { kind: 'note' as const, id: 'n' }, x, y: 60 });

  it('draws the board with the dragged thing where it is, and as it is once the drag ends', () => {
    const drag = itemDragStore();
    const heard = vi.fn();
    drag.subscribe(heard);
    expect(drag.shown(board)).toBe(board);
    const key = drag.begin(() => {});
    drag.change(board, key, note(40));
    expect(drag.shown(board).notes[0]).toMatchObject({ x: 40, y: 60 });
    expect(drag.placed('n')).toEqual({ x: 40, y: 60 });
    expect(drag.placed('a')).toBeNull();
    drag.end(key);
    expect(drag.shown(board)).toBe(board);
    expect(drag.placed('n')).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('draws a board that already has the move the same, so committing before the drag ends shows nothing twice', () => {
    const drag = itemDragStore();
    const moving = { item: { kind: 'frame' as const, id: 'a' }, x: 300, y: 0 };
    drag.change(
      board,
      drag.begin(() => {}),
      moving,
    );
    const committed = movedOnBoard(board, moving);
    expect(drag.shown(committed).frames.map((f) => f.x)).toEqual([300, 2300, 5000]);
  });

  it('keeps two drags apart: each is drawn, and ending one leaves the other', () => {
    const drag = itemDragStore();
    const one = drag.begin(() => {});
    const two = drag.begin(() => {});
    drag.change(board, one, note(40));
    drag.change(board, two, { item: { kind: 'frame', id: 'c' }, x: 6000, y: 0 });
    expect(drag.placed('n')).toEqual({ x: 40, y: 60 });
    expect(drag.placed('c')).toEqual({ x: 6000, y: 0 });
    drag.end(one);
    expect(drag.placed('n')).toBeNull();
    expect(drag.placed('c')).toEqual({ x: 6000, y: 0 });
    expect(drag.shown(board).frames[2].x).toBe(6000);
  });

  it('holds an edge being dragged as a size, and draws the sizes without that screen', () => {
    const drag = itemDragStore();
    const key = drag.begin(() => {});
    drag.change(board, key, { item: { kind: 'frame', id: 'c' }, size: 1200 });
    expect(drag.sized('c')).toBe(1200);
    expect(drag.shown(board).frames[2].height).toBe(1200);
    expect(drag.shownSizes({ c: { width: 1, height: 2 } })).toEqual({});
    drag.end(key);
    expect(drag.sized('c')).toBeNull();
  });

  it('cancels every drag, telling each to let go, and says whether there was one', () => {
    const drag = itemDragStore();
    expect(drag.cancel()).toBe(false);
    const stop = vi.fn();
    const key = drag.begin(stop);
    drag.change(board, key, note(40));
    expect(drag.cancel()).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
    expect(drag.shown(board)).toBe(board);
    drag.change(board, key, note(80));
    expect(drag.placed('n')).toBeNull();
    expect(drag.cancel()).toBe(false);
  });

  it('leaves a drag already let go to be drawn until it ends, and undo after it is undo', () => {
    // The pointer is up and the move is on the board; only its drawing waits for the next frame. A key pressed in
    // that frame (a click, Backspace and ⌘Z in quick succession) is not mid-drag.
    const drag = itemDragStore();
    const stop = vi.fn();
    const key = drag.begin(stop);
    drag.change(board, key, note(40));
    drag.release(key);
    expect(drag.cancel()).toBe(false);
    expect(stop).not.toHaveBeenCalled();
    expect(drag.placed('n')).toEqual({ x: 40, y: 60 });
    drag.end(key);
    expect(drag.placed('n')).toBeNull();
  });

  it('still cancels a drag held beside one let go', () => {
    const drag = itemDragStore();
    const first = drag.begin(vi.fn());
    drag.change(board, first, note(40));
    drag.release(first);
    const stop = vi.fn();
    drag.begin(stop);
    expect(drag.cancel()).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
  });

  it('holds a press that has not moved yet, so Esc and undo cancel it and nothing is ever drawn from it', () => {
    // A press is a drag from the start, held but pending until the pointer is past the click slop: Esc or undo in that
    // time stop it following the pointer.
    const drag = itemDragStore();
    const stop = vi.fn();
    const key = drag.begin(stop);
    expect(drag.placed('n')).toBeNull();
    expect(drag.shown(board)).toBe(board);
    expect(drag.cancel()).toBe(true);
    expect(stop).toHaveBeenCalledOnce();
    // Whatever the pointer does after, the press holds nothing.
    drag.change(board, key, note(40));
    expect(drag.placed('n')).toBeNull();
    expect(drag.cancel()).toBe(false);
  });

  it('lets a press that was a click go with nothing drawn or left held', () => {
    const drag = itemDragStore();
    const stop = vi.fn();
    const key = drag.begin(stop);
    drag.release(key);
    expect(drag.cancel()).toBe(false);
    drag.end(key);
    expect(drag.shown(board)).toBe(board);
    expect(stop).not.toHaveBeenCalled();
  });
});
