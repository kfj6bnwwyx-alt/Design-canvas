import { describe, expect, it } from 'vitest';
import { type Board, FRAME_GAP, type FrameModel } from '../model/board.ts';
import { BOARD_VERSION, MAX_COORD, parseBoard } from '../model/boardParse.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { NO_ROOM } from './duplicates.ts';
import { inSizeSet, setMembers, sizeRow, whyNoSizes, withDetached, withFrameMoved, withSizeRow } from './sizeSets.ts';

const frame = (id: string, x: number, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Laptop',
  x,
  y: 0,
  ...more,
});
const boardOf = (...frames: FrameModel[]): Board => ({ frames, notes: [], connectors: [] });

describe('size sets', () => {
  const set = boardOf(
    frame('a', 0, { sizeSet: 's1' }),
    frame('b', 2000, { sizeSet: 's1', device: 'Mobile' }),
    frame('c', 4000),
  );

  it('knows the screens of a set, and that a screen alone is in none', () => {
    expect(setMembers(set.frames, set.frames[0]).map((f) => f.id)).toEqual(['a', 'b']);
    expect(inSizeSet(set.frames, set.frames[0])).toBe(true);
    expect(inSizeSet(set.frames, set.frames[2])).toBe(false);
    // The rest of its set deleted: on its own.
    expect(inSizeSet([set.frames[0]], set.frames[0])).toBe(false);
  });

  it('moves the whole set together, or one alone', () => {
    const moved = withFrameMoved(set, 'b', { x: 2100, y: 50 });
    expect(moved.frames.map((f) => [f.x, f.y])).toEqual([
      [100, 50],
      [2100, 50],
      [4000, 0],
    ]);
    const alone = withFrameMoved(set, 'b', { x: 2100, y: 50 }, true);
    expect(alone.frames.map((f) => [f.x, f.y])).toEqual([
      [0, 0],
      [2100, 50],
      [4000, 0],
    ]);
  });

  it('adds sizes in a row beside their screen, past anything in the way, in one set with it', () => {
    const b = boardOf(frame('a', 0), frame('other', 1280 + FRAME_GAP));
    const row = sizeRow(b, b.frames[0], ['Tablet', 'Mobile'], {});
    // The Laptop in the way is stepped over.
    const start = 1280 + FRAME_GAP + 1280 + FRAME_GAP;
    expect(row.frames.map((f) => [f.device, f.x, f.y])).toEqual([
      ['Tablet', start, 0],
      ['Mobile', start + 768 + FRAME_GAP, 0],
    ]);
    const next = withSizeRow(b, 'a', row);
    expect(next.frames.filter((f) => f.sizeSet === row.set).map((f) => f.id)).toEqual([
      'a',
      ...row.frames.map((f) => f.id),
    ]);
    expect(next.frames.find((f) => f.id === 'other')?.sizeSet).toBeUndefined();
  });

  it('adds only as many as the board has room for, and never past where a saved board can be read', () => {
    const many = boardOf(...Array.from({ length: MAX_SCREENS - 1 }, (_, i) => frame(`f${i}`, i * 2000)));
    expect(sizeRow(many, many.frames[0], ['Tablet', 'Mobile'], {}).frames.map((f) => f.device)).toEqual(['Tablet']);
    // Near the edge only those with room get added, each in its own place: none stacked at the edge.
    const far = boardOf(frame('a', MAX_COORD - 1280 - 1000));
    const row = sizeRow(far, far.frames[0], ['Tablet', 'Mobile'], {}).frames;
    expect(row.map((f) => f.device)).toEqual(['Tablet']);
    for (const f of row) expect(f.x).toBeLessThanOrEqual(MAX_COORD);
    expect(sizeRow(boardOf(frame('a', MAX_COORD - 100)), frame('a', MAX_COORD - 100), ['Mobile'], {}).frames).toEqual(
      [],
    );
  });

  it('says why sizes are refused', () => {
    const edge = boardOf(frame('a', MAX_COORD - 100));
    expect(whyNoSizes(edge, edge.frames[0], ['Mobile'], {})).toBe(NO_ROOM);
    const open = boardOf(frame('a', 0));
    expect(whyNoSizes(open, open.frames[0], ['Mobile', 'Tablet'], {})).toBeNull();
    const many = boardOf(...Array.from({ length: MAX_SCREENS - 1 }, (_, i) => frame(`f${i}`, i * 2000)));
    expect(whyNoSizes(many, many.frames[0], ['Tablet', 'Mobile'], {})).toMatch(/room for 1 more/);
  });

  it('keeps a dragged set inside where a saved board can be read, in its shape', () => {
    const b = boardOf(frame('a', 0, { sizeSet: 's' }), frame('b', 2000, { sizeSet: 's' }), frame('c', 9000));
    const moved = withFrameMoved(b, 'a', { x: MAX_COORD, y: -2 * MAX_COORD });
    const [a, m, c] = moved.frames;
    expect(m.x - a.x).toBe(2000);
    expect(m.y).toBe(a.y);
    expect(m.x).toBeLessThanOrEqual(MAX_COORD);
    expect(a.y).toBeGreaterThanOrEqual(-MAX_COORD);
    expect(c.x).toBe(9000);
    expect(parseBoard({ version: BOARD_VERSION, ...moved })?.frames).toHaveLength(3);
    // One moved alone is kept inside too.
    expect(withFrameMoved(b, 'c', { x: 5 * MAX_COORD, y: 0 }, true).frames[2].x).toBe(MAX_COORD);
  });

  it('adds to the set a screen is already in', () => {
    const row = sizeRow(set, set.frames[0], ['Tablet'], {});
    expect(row.set).toBe('s1');
  });

  it('detaches a screen; the last one left leaves too', () => {
    const three = boardOf(
      frame('a', 0, { sizeSet: 's' }),
      frame('b', 0, { sizeSet: 's' }),
      frame('c', 0, { sizeSet: 's' }),
    );
    expect(withDetached(three, 'a').frames.map((f) => f.sizeSet)).toEqual([undefined, 's', 's']);
    expect(withDetached(set, 'a').frames.map((f) => f.sizeSet)).toEqual([undefined, undefined, undefined]);
    expect(withDetached(set, 'c')).toBe(set);
  });

  it('is saved and read back, and a set of one is read as none', () => {
    expect(parseBoard({ version: BOARD_VERSION, ...set })).toEqual(set);
    const lone = parseBoard({ version: BOARD_VERSION, ...boardOf(frame('a', 0, { sizeSet: 's1' }), frame('b', 0)) });
    expect(lone?.frames[0].sizeSet).toBeUndefined();
    const bad = parseBoard({ version: BOARD_VERSION, ...boardOf(frame('a', 0, { sizeSet: 'not an id!' })) });
    expect(bad?.frames[0]).toEqual(frame('a', 0));
  });
});
