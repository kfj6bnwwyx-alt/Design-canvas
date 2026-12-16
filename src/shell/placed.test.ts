import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import type { Board, FrameModel } from './board.ts';
import { arrangeScreens, cornerOf, newScreens, newScreensAt } from './boardArrange.ts';
import { arrangedBoard } from './boardMaking.ts';
import type { Size } from './camera.ts';
import { clearOfOthers, obstaclesFor } from './freeSpace.ts';
import {
  movedSnapshot,
  PLACED_LIVE_MS,
  placedGroup,
  type Riding,
  reflowPlaced,
  withMoves,
  withoutHeld,
  withPlaced,
} from './placed.ts';
import { sizeRow } from './sizeSets.ts';
import { LABEL_SPACE } from './viewport.ts';

// CPU-bound with nothing to wait for: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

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
    return { full, made, grid: group, rowGroup, row, b: source };
  }

  it('has its row laid out again beside the source the grid moved, in free space', () => {
    const { full, made, grid, rowGroup, row, b } = withRowOfB();
    const out = reflowPlaced([grid, rowGroup], full, tall(made[0].id)(2192), NOW + 300);
    const moved = withMoves(full, out.moves);
    const nowB = moved.frames.find((f) => f.id === b.id) as FrameModel;
    const nowRow = moved.frames.find((f) => f.id === row.frames[0].id) as FrameModel;
    expect(nowB.y).toBeGreaterThan(b.y);
    expect(nowRow.y).toBe(nowB.y);
    expect(nowRow.x).toBeGreaterThanOrEqual(nowB.x + 1280 + 80);
    expect(out.groups).toHaveLength(2);
  });

  it('is the same whichever order the groups come in', () => {
    const { full, made, grid, rowGroup } = withRowOfB();
    const sizes = tall(made[0].id)(2192);
    const one = reflowPlaced([grid, rowGroup], full, sizes, NOW + 300);
    const two = reflowPlaced([rowGroup, grid], full, sizes, NOW + 300);
    expect(two.moves.slice().sort((x, y) => x.id.localeCompare(y.id))).toEqual(
      one.moves.slice().sort((x, y) => x.id.localeCompare(y.id)),
    );
  });

  it('leaves a row that is no longer live where it is, and moves only the grid', () => {
    const { full, made, grid, row } = withRowOfB();
    const out = reflowPlaced([grid], full, tall(made[0].id)(2192), NOW + 300);
    expect(out.moves.some((m) => m.id === row.frames[0].id)).toBe(false);
  });

  it('moves screens of the same set that are both members, each by its own layout only', () => {
    const base = boardOf(frame('s', 0, 0, { sizeSet: 'k' }), frame('m', 0, 1000, { sizeSet: 'k', device: 'Mobile' }));
    const group = placedGroup({ kind: 'grid', request: { by: 'device' } }, base.frames, {}, NOW);
    const out = reflowPlaced([group], base, tall('s')(2400), NOW + 300);
    const moved = withMoves(base, out.moves);
    const [s, m] = moved.frames;
    expect(out.moves.every((x) => ['s', 'm'].includes(x.id))).toBe(true);
    expect(s.y + 2400 + LABEL_SPACE).toBeLessThanOrEqual(m.y);
  });

  it('is not moved by a screen a person had put in a set with a screen that moves', () => {
    const { board, made, group } = placedPages();
    const mine = frame('mine', 5000, 5000, { sizeSet: 'z' });
    const withSet = {
      ...board,
      frames: [...board.frames.map((f) => (f.id === made[1].id ? { ...f, sizeSet: 'z' } : f)), mine],
    };
    const out = reflowPlaced([group], withSet, tall(made[0].id)(2192), NOW + 300);
    expect(out.moves.some((m) => m.id === 'mine')).toBe(false);
  });
});

describe('a layout among things it must not move', () => {
  const note = (id: string, x: number, y: number) => ({ id, x, y, runs: [] });

  it('goes around a screen below it, and moves nothing but its own screens', () => {
    const { board, made, group } = placedPages();
    const wall = frame('wall', made[1].x, made[1].y + 1500, { height: 600 });
    const withWall = { ...board, frames: [...board.frames, wall] };
    const sizes = tall(made[0].id)(2192);
    const out = reflowPlaced([group], withWall, sizes, NOW + 300);
    expect(out.groups).toHaveLength(1);
    expect(out.moves.every((m) => made.some((f) => f.id === m.id))).toBe(true);
    expect(
      clearOfOthers(
        withMoves(withWall, out.moves),
        made.map((f) => f.id),
        sizes,
      ),
    ).toBe(true);
  });

  it('goes around notes and cards, as they are drawn', () => {
    const { board, made, group } = placedPages();
    const [a, , c] = made;
    const notes = [note('n1', c.x + 200, c.y + 2300), note('n2', a.x + 300, a.y + 1100)];
    const doc = { id: 'd1', x: a.x, y: a.y + 2600, slug: 'x', width: 400 };
    const among = { ...board, notes, docs: [doc] };
    const cards = { n1: 1500, d1: 900 };
    const sizes = tall(made[0].id)(2192);
    const out = reflowPlaced([group], among, sizes, NOW + 300, cards);
    expect(out.groups).toHaveLength(1);
    const after = withMoves(among, out.moves);
    expect(
      clearOfOthers(
        after,
        made.map((f) => f.id),
        sizes,
        cards,
      ),
    ).toBe(true);
    expect(after.notes).toEqual(notes);
  });

  it('is made around a note from the start', () => {
    const base = { ...boardOf(frame('old', 0, 0)), notes: [note('n', 1500, 1200)] };
    const made = newScreens(base, {}, [
      { path: '/a', device: 'Laptop' },
      { path: '/b', device: 'Laptop' },
      { path: '/c', device: 'Laptop' },
    ]);
    const board = { ...base, frames: [...base.frames, ...made] };
    expect(
      clearOfOthers(
        board,
        made.map((f) => f.id),
        {},
      ),
    ).toBe(true);
  });

  it('is laid out around a screen put in the way while the pages load', () => {
    const { board, made, group } = placedPages();
    const dragged = frame('dragged', made[1].x + 100, made[1].y + 1000, { height: 700 });
    const among = { ...board, frames: [...board.frames, dragged] };
    const sizes = tall(made[0].id)(2192);
    const out = reflowPlaced([group], among, sizes, NOW + 300);
    expect(out.moves.some((m) => m.id === 'dragged')).toBe(false);
    expect(
      clearOfOthers(
        withMoves(among, out.moves),
        made.map((f) => f.id),
        sizes,
      ),
    ).toBe(true);
  });
});

describe('a row whose screens were off the board while its source moved', () => {
  it('is laid out beside the source where it is now when they come back', () => {
    const { full, made, grid, rowGroup, row } = (() => {
      const base = placedPages();
      const b = base.made[1];
      const source = { ...b, sizeSet: 's1' };
      const rowOfB = sizeRow(
        { ...base.board, frames: base.board.frames.map((f) => (f.id === b.id ? source : f)) },
        source,
        ['Mobile'],
        {},
      );
      const frames = [...base.board.frames.map((f) => (f.id === b.id ? source : f)), ...rowOfB.frames];
      return {
        full: { ...base.board, frames },
        made: base.made,
        grid: base.group,
        row: rowOfB,
        rowGroup: placedGroup({ kind: 'row', source: b.id }, rowOfB.frames, {}, NOW + 100, source),
      };
    })();
    const away = { ...full, frames: full.frames.filter((f) => !row.frames.some((r) => r.id === f.id)) };
    const sizes = tall(made[0].id)(2192);
    const during = reflowPlaced([grid, rowGroup], away, sizes, NOW + 300);
    const moved = withMoves(away, during.moves);
    // The screens come back where the redo had them, beside the source's old place.
    const back = { ...moved, frames: [...moved.frames, ...row.frames] };
    const after = reflowPlaced(during.groups, back, sizes, NOW + 600);
    const source = withMoves(back, after.moves).frames.find((f) => f.id === made[1].id) as FrameModel;
    const copy = withMoves(back, after.moves).frames.find((f) => f.id === row.frames[0].id) as FrameModel;
    expect(copy.y).toBe(source.y);
    expect(copy.x).toBeGreaterThanOrEqual(source.x + 1280);
  });
});

describe('a batch pushed down by something in its way', () => {
  it('comes back up to where it was first laid when the thing is no longer in the way', () => {
    const base = { ...boardOf(frame('old', 0, 0)), notes: [{ id: 'n', x: 1500, y: 1100, runs: [] }] };
    const { frames: made, origin } = newScreensAt(base, {}, [{ path: '/osc', device: 'Laptop' }]);
    const board = { ...base, frames: [...base.frames, ...made] };
    const group = placedGroup({ kind: 'grid', request: { by: 'page' } }, made, {}, NOW, undefined, origin);
    const id = made[0].id;
    const grown = reflowPlaced([group], board, tall(id)(2500), NOW + 100);
    const down = withMoves(board, grown.moves);
    expect(down.frames.find((f) => f.id === id)?.y).toBeGreaterThan(1100);
    const shrunk = reflowPlaced(grown.groups, down, tall(id)(280), NOW + 2000);
    expect(withMoves(down, shrunk.moves).frames.find((f) => f.id === id)?.y).toBe(origin.y);
  });
});

describe('any reflow', () => {
  /** A small deterministic generator, so a failure can be replayed. */
  const random = (seed: number) => () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  /** A board with screens, notes and cards put anywhere, and a batch of new screens placed among them. */
  function crowded(seed: number) {
    const r = random(seed);
    const pick = (n: number) => Math.floor(r() * n);
    const hand = Array.from({ length: pick(4) }, (_, i) =>
      frame(`h${i}`, pick(8) * 700, pick(6) * 600 - 300, { height: 300 + pick(1500) }),
    );
    const notes = Array.from({ length: pick(4) }, (_, i) => ({
      id: `n${i}`,
      x: pick(8) * 600,
      y: pick(7) * 600 - 600,
      runs: [],
    }));
    const docs = Array.from({ length: pick(3) }, (_, i) => ({
      id: `d${i}`,
      x: pick(8) * 600,
      y: pick(7) * 600,
      slug: 's',
      width: 400,
    }));
    const cards = Object.fromEntries([...notes, ...docs].map((c) => [c.id, 100 + pick(1800)]));
    const base: Board = { frames: [frame('old', 0, 0), ...hand], notes, docs, connectors: [] };
    const pages = Array.from({ length: 2 + pick(4) }, (_, i) => ({
      path: `/p${i}`,
      device: ['Laptop', 'Mobile'][pick(2)],
    }));
    const { frames: made, origin } = newScreensAt(base, {}, pages, cards);
    const by: 'page' | 'device' = r() < 0.5 ? 'page' : 'device';
    return { r, pick, base, made, origin, cards, by };
  }

  it('moves only screens of its groups, never gives up for want of room, and leaves nothing covered', () => {
    let dropped = 0;
    let covering = 0;
    const runs = 1000;
    for (let seed = 1; seed <= runs; seed++) {
      const { r, pick, base, made, origin, cards, by } = crowded(seed);
      const ids = made.map((f) => f.id);
      let board: Board = { ...base, frames: [...base.frames, ...made] };
      // Placed among the others: the first layout already goes around them.
      expect(clearOfOthers(board, ids, {}, cards)).toBe(true);
      let groups = [placedGroup({ kind: 'grid', request: { by } }, made, {}, NOW, undefined, origin)];
      let sizes: Record<string, Size> = {};
      for (const id of [...ids].sort(() => r() - 0.5)) {
        sizes = { ...sizes, [id]: { width: 1280, height: 300 + pick(3700) } };
        const out = reflowPlaced(groups, board, sizes, NOW + 100, cards);
        expect(out.moves.every((m) => ids.includes(m.id))).toBe(true);
        board = withMoves(board, out.moves);
        groups = out.groups;
      }
      if (!groups.length) dropped++;
      if (!clearOfOthers(board, ids, sizes, cards)) covering++;
      // Where a fresh layout from the first place puts them now: a layout pushed down once doesn't stay down.
      const mine = board.frames.filter((f) => ids.includes(f.id));
      const around = obstaclesFor(board, sizes, cards, new Set(ids));
      const fresh = arrangeScreens(mine, sizes, { by }, around, origin);
      expect(fresh.map((f) => [f.id, f.x, f.y])).toEqual(mine.map((f) => [f.id, f.x, f.y]));
    }
    expect({ dropped, covering }).toEqual({ dropped: 0, covering: 0 });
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

describe('headings carried along with an arranged grid', () => {
  /** Two pages arranged in rows, a heading over the second, with the device's height reserved. */
  function arranged() {
    const frames = [frame('a', 0, 0), frame('b', 0, 3000)];
    const heading = { id: 't', x: 0, y: 3000 - 300, text: 'Second', size: 'l' as const };
    const base: Board = { ...boardOf(...frames), headings: [heading] };
    let riding: Riding | undefined;
    const board = arrangedBoard(base, {}, { by: 'page' }, (_f, _o, r) => {
      riding = r;
    });
    const made = board.frames;
    const group = placedGroup(
      { kind: 'grid', request: { by: 'page' } },
      made,
      {},
      NOW,
      undefined,
      cornerOf(made),
      riding,
    );
    return { board, group };
  }

  it('moves the heading with its row when the row before it turns out taller', () => {
    const { board, group } = arranged();
    const sizes = tall('a')(2600);
    const { moves } = reflowPlaced([group], board, sizes, NOW + 300);
    const after = withMoves(board, moves);
    const b = after.frames.find((f) => f.id === 'b') as FrameModel;
    const t = after.headings?.[0];
    expect(t).toMatchObject({ x: b.x, y: b.y - 300 });
    // Clear of the taller row above it.
    expect(t?.y ?? 0).toBeGreaterThan(2600);
    expect(movedSnapshot(moves)({ board }).board.headings?.[0]).toEqual(t);
  });

  it('leaves a heading someone moved since where they put it', () => {
    const { board, group } = arranged();
    const touched = { ...board, headings: board.headings?.map((h) => ({ ...h, x: h.x - 5000 })) };
    const { moves } = reflowPlaced([group], touched, tall('a')(2600), NOW + 300);
    expect(withMoves(touched, moves).headings).toEqual(touched.headings);
  });
});
