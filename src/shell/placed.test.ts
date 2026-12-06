import { describe, expect, it } from 'vitest';
import type { Board, FrameModel } from './board.ts';
import { newScreens } from './boardArrange.ts';
import type { Size } from './camera.ts';
import {
  movedSnapshot,
  PLACED_LIVE_MS,
  placedGroup,
  reflowPlaced,
  withMoves,
  withoutHeld,
  withPlaced,
} from './placed.ts';
import { sizeRow } from './sizeSets.ts';
import { LABEL_SPACE } from './viewport.ts';

const NOW = 1_000_000;
const boardOf = (...frames: FrameModel[]): Board => ({ frames, notes: [], connectors: [] });
const frame = (id: string, x: number, y: number, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: `/${id}`,
  device: 'Laptop',
  x,
  y,
  ...more,
});
const tall =
  (...ids: string[]) =>
  (h: number, width = 1280) =>
    Object.fromEntries(ids.map((id) => [id, { width, height: h }]));

/** Three new pages, placed as the Add pages menu places them, with the device's height reserved. */
function placedPages() {
  const base = boardOf(frame('old', 0, 0));
  const made = newScreens(base, {}, [
    { path: '/a', device: 'Laptop' },
    { path: '/b', device: 'Laptop' },
    { path: '/c', device: 'Laptop' },
  ]);
  const group = placedGroup({ kind: 'grid', request: { by: 'page' } }, made, {}, NOW);
  return { board: { ...base, frames: [...base.frames, ...made] }, made, group };
}

const bottomOf = (f: FrameModel, sizes: Record<string, Size>) => f.y + (sizes[f.id]?.height ?? 800);

describe('screens placed before their pages were measured', () => {
  it('are laid out again when a page turns out taller, so none covers the next', () => {
    const { board, made, group } = placedPages();
    const [a, b, c] = made;
    expect(b.y - a.y).toBe(800 + LABEL_SPACE + 160);
    const sizes = tall(a.id)(2192);
    const { moves, groups } = reflowPlaced([group], board, sizes, NOW + 300);
    const moved = withMoves(board, moves).frames;
    const [a2, b2, c2] = ['a', 'b', 'c'].map((p) => moved.find((f) => f.path === `/${p}`) as FrameModel);
    expect(bottomOf(a2, sizes) + LABEL_SPACE).toBeLessThanOrEqual(b2.y);
    expect(bottomOf(b2, sizes) + LABEL_SPACE).toBeLessThanOrEqual(c2.y);
    // The block stays where it was put, and what was on the board is not touched.
    expect({ x: a2.x, y: a2.y }).toEqual({ x: a.x, y: a.y });
    expect(moved.find((f) => f.id === 'old')).toEqual(board.frames[0]);
    expect(groups).toHaveLength(1);
    expect(c.id).toBe(c2.id);
  });

  it('are laid out again for each page as it is measured, and again if a page grows after', () => {
    const { board, made, group } = placedPages();
    const first = reflowPlaced([group], board, tall(made[0].id)(1500), NOW + 250);
    const afterFirst = withMoves(board, first.moves);
    const second = reflowPlaced(
      first.groups,
      afterFirst,
      { ...tall(made[0].id)(1500), ...tall(made[1].id)(2000) },
      NOW + 900,
    );
    expect(second.moves.length).toBeGreaterThan(0);
    const afterSecond = withMoves(afterFirst, second.moves);
    const third = reflowPlaced(
      second.groups,
      afterSecond,
      { ...tall(made[0].id)(1500), ...tall(made[1].id)(3000) },
      NOW + 2000,
    );
    expect(third.moves.map((m) => m.id)).toEqual([made[2].id]);
  });

  it('are left alone when nothing changed, and the layout is not made again', () => {
    const { board, group } = placedPages();
    const out = reflowPlaced([group], board, {}, NOW + 5000);
    expect(out.moves).toEqual([]);
    expect(out.groups).toEqual([group]);
  });

  it('are not moved once someone moved or resized one', () => {
    const { board, made, group } = placedPages();
    const sizes = tall(made[0].id)(2192);
    const edits: Array<(f: FrameModel) => FrameModel | null> = [
      (f) => (f.id === made[1].id ? { ...f, x: f.x + 10 } : f),
      (f) => (f.id === made[1].id ? { ...f, height: 900 } : f),
      (f) => (f.id === made[1].id ? { ...f, device: 'Mobile' } : f),
    ];
    for (const edit of edits) {
      const touched = { ...board, frames: board.frames.flatMap((f) => edit(f) ?? []) };
      const out = reflowPlaced([group], touched, sizes, NOW + 300);
      expect(out.moves).toEqual([]);
      expect(out.groups).toEqual([]);
    }
  });

  it('are moved only for a while', () => {
    const { board, made, group } = placedPages();
    const out = reflowPlaced([group], board, tall(made[0].id)(2192), NOW + PLACED_LIVE_MS + 1);
    expect(out).toEqual({ groups: [], moves: [] });
  });

  it('are not moved by a group that has been replaced by a later layout of them', () => {
    const { made, group } = placedPages();
    const later = placedGroup({ kind: 'grid', request: { by: 'device' } }, made, {}, NOW + 10);
    expect(withPlaced([group], later)).toEqual([later]);
    const other = placedGroup({ kind: 'grid', request: { by: 'page' } }, [frame('z', 0, 0)], {}, NOW);
    expect(withPlaced([other], later)).toEqual([other, later]);
  });
});

describe('a row of other sizes', () => {
  /** A page shown at two more sizes beside it, with a screen of its own below the row. */
  function placedRow() {
    const source = frame('src', 0, 0);
    const below = frame('below', 1400, 1100);
    const base = boardOf(source, below);
    const row = sizeRow(base, source, ['Tablet', 'Mobile'], {});
    const board = { ...base, frames: [...base.frames, ...row.frames] };
    const group = placedGroup({ kind: 'row', source: 'src' }, row.frames, {}, NOW, source);
    return { board, row, group, below };
  }

  it('moves clear of a screen below when a page turns out taller', () => {
    const { board, row, group, below } = placedRow();
    const sizes = tall(row.frames[0].id)(2192, 768);
    const { moves } = reflowPlaced([group], board, sizes, NOW + 300);
    expect(moves.length).toBe(2);
    const moved = withMoves(board, moves);
    const [first, second] = row.frames.map((f) => moved.frames.find((x) => x.id === f.id) as FrameModel);
    expect(first.y).toBe(0);
    expect(first.x).toBeGreaterThanOrEqual(below.x + 1280 + 80);
    expect(second.x).toBeGreaterThan(first.x);
    expect(moved.frames.find((f) => f.id === 'below')).toEqual(below);
  });

  it('stays where it is while it clears everything', () => {
    const { board, row, group } = placedRow();
    expect(reflowPlaced([group], board, tall(row.frames[0].id)(820, 768), NOW + 300).moves).toEqual([]);
  });

  it('is left alone when its source was moved', () => {
    const { board, row, group } = placedRow();
    const moved = { ...board, frames: board.frames.map((f) => (f.id === 'src' ? { ...f, x: 10 } : f)) };
    const out = reflowPlaced([group], moved, tall(row.frames[0].id)(2192, 768), NOW + 300);
    expect(out).toEqual({ groups: [], moves: [] });
  });
});

describe('withMoves', () => {
  it('moves a screen only if it is where the move found it', () => {
    const board = boardOf(frame('a', 0, 0), frame('b', 100, 100));
    const out = withMoves(board, [
      { id: 'a', from: { x: 0, y: 0 }, to: { x: 5, y: 6 } },
      { id: 'b', from: { x: 0, y: 0 }, to: { x: 5, y: 6 } },
    ]);
    expect(out.frames.map((f) => [f.x, f.y])).toEqual([
      [5, 6],
      [100, 100],
    ]);
    expect(withMoves(board, [])).toBe(board);
  });
});

describe('movedSnapshot', () => {
  it('puts screens where they are now in a step that had them where they were placed, and leaves other steps', () => {
    const move = { id: 'a', from: { x: 0, y: 0 }, to: { x: 0, y: 900 } };
    const before = { board: boardOf(frame('a', 0, 0)), edits: 1 };
    const without = { board: boardOf(frame('z', 0, 0)), edits: 2 };
    expect(movedSnapshot([move])(before).board.frames[0].y).toBe(900);
    expect(movedSnapshot([move])(before).edits).toBe(1);
    expect(movedSnapshot([move])(without)).toBe(without);
  });
});

describe('a size set among placed screens', () => {
  /** Pages a, b, c placed; then b shown at Mobile too, beside it, in a set. */
  function withRowOfB() {
    const { board, made, group } = placedPages();
    const b = made[1];
    const source = { ...b, sizeSet: 's1' };
    const row = sizeRow(
      { ...board, frames: board.frames.map((f) => (f.id === b.id ? source : f)) },
      source,
      ['Mobile'],
      {},
    );
    const full = {
      ...board,
      frames: [...board.frames.map((f) => (f.id === b.id ? source : f)), ...row.frames],
    };
    const rowGroup = placedGroup({ kind: 'row', source: b.id }, row.frames, {}, NOW + 100, source);
    // The grid remembers b as it was; the row group now holds it as its source.
    const grid = { ...group, recorded: { ...group.recorded, [b.id]: { ...group.recorded[b.id] } } };
    return { full, made, grid, rowGroup, row, b: source };
  }

  it('moves as one: the rest of the set goes with a screen a layout moves, and the layouts still hold', () => {
    const { full, made, grid, rowGroup, row, b } = withRowOfB();
    const sizes = tall(made[0].id)(2192);
    const out = reflowPlaced([grid, rowGroup], full, sizes, NOW + 300);
    const moved = withMoves(full, out.moves);
    const nowB = moved.frames.find((f) => f.id === b.id) as FrameModel;
    const nowRow = moved.frames.find((f) => f.id === row.frames[0].id) as FrameModel;
    expect(nowB.y).toBeGreaterThan(b.y);
    expect(nowRow.y - nowB.y).toBe(row.frames[0].y - b.y);
    expect(nowRow.x - nowB.x).toBe(row.frames[0].x - b.x);
    expect(out.groups).toHaveLength(2);
  });

  it('keeps the screen a row was laid out beside where it is when the row moves', () => {
    const { full, row, b, rowGroup } = withRowOfB();
    const sizes = { ...tall(row.frames[0].id)(2600, 390) };
    const out = reflowPlaced([rowGroup], full, sizes, NOW + 300);
    expect(out.moves.every((m) => m.id !== b.id)).toBe(true);
  });
});

describe('placed screens and undo', () => {
  it('survive the placing being undone and done again, and are laid out for what measured meanwhile', () => {
    const { board, made, group } = placedPages();
    const undone = { ...board, frames: board.frames.filter((f) => !made.some((m) => m.id === f.id)) };
    const during = reflowPlaced([group], undone, tall(made[0].id)(2192), NOW + 500);
    expect(during.moves).toEqual([]);
    expect(during.groups).toEqual([group]);
    const again = reflowPlaced(during.groups, board, tall(made[0].id)(2192), NOW + 900);
    expect(again.moves.length).toBeGreaterThan(0);
  });

  it('still end when a screen that is there was moved', () => {
    const { board, made, group } = placedPages();
    const moved = { ...board, frames: board.frames.map((f) => (f.id === made[2].id ? { ...f, y: f.y + 1 } : f)) };
    expect(reflowPlaced([group], moved, {}, NOW + 10).groups).toEqual([]);
  });
});

describe('withoutHeld', () => {
  it('forgets a layout once a screen of it, or what it was laid out beside, is picked up', () => {
    const { made, group } = placedPages();
    expect(withoutHeld([group], (id) => id === made[1].id)).toEqual([]);
    expect(withoutHeld([group], (id) => id === 'old')).toEqual([group]);
  });
});
