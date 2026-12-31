import { describe, expect, it } from 'vitest';
import { type Board, defaultBoard, type FrameModel } from './board.ts';
import { mergeBoards } from './boardMerge.ts';

const start = defaultBoard('http://localhost:3000');
const frame = (id: string, x = 0, y = 0): FrameModel => ({ ...start.frames[0], id, x, y });
const note = (id: string, x = 0) => ({ id, x, y: 0, runs: [] });
const line = (id: string, from: string, to: string) => ({
  id,
  from: { item: from },
  to: { item: to },
  arrow: 'end' as const,
  dash: false,
});
const boardOf = (parts: Partial<Board>): Board => ({ frames: [], notes: [], connectors: [], ...parts });
const heading = (id: string, text = id, x = 0) => ({ id, x, y: 0, text, size: 'm' as const });
const ids = (list: { id: string }[]) => list.map((i) => i.id);

describe('mergeBoards', () => {
  const base = boardOf({ frames: [frame('a'), frame('b')], notes: [note('n')] });

  it('takes the field only one side changed, from either side', () => {
    const mine = boardOf({ ...base, frames: [frame('a', 10), frame('b')] });
    const theirs = boardOf({ ...base, frames: [frame('a'), frame('b', 0, 7)] });
    const out = mergeBoards(base, mine, theirs);
    expect(out.clashes).toEqual([]);
    expect(out.board.frames.map((f) => [f.id, f.x, f.y])).toEqual([
      ['a', 10, 0],
      ['b', 0, 7],
    ]);
  });

  it('merges two changes to different fields of the same thing', () => {
    const mine = boardOf({ ...base, frames: [frame('a', 10), frame('b')] });
    const theirs = boardOf({ ...base, frames: [frame('a', 0, 4), frame('b')] });
    const out = mergeBoards(base, mine, theirs);
    expect(out.clashes).toEqual([]);
    expect(out.board.frames[0]).toMatchObject({ x: 10, y: 4 });
  });

  it('keeps theirs in order, then what this side added; and both additions', () => {
    const mine = boardOf({ ...base, frames: [frame('a'), frame('b'), frame('m1')] });
    const theirs = boardOf({ ...base, frames: [frame('t1'), frame('a'), frame('b')] });
    expect(ids(mergeBoards(base, mine, theirs).board.frames)).toEqual(['t1', 'a', 'b', 'm1']);
  });

  it('removes a thing one side removed and the other left alone, either way round', () => {
    const gone = boardOf({ ...base, frames: [frame('a')] });
    expect(ids(mergeBoards(base, gone, base).board.frames)).toEqual(['a']);
    expect(ids(mergeBoards(base, base, gone).board.frames)).toEqual(['a']);
  });

  it('keeps a thing one side removed and the other changed, and says so', () => {
    const removed = boardOf({ ...base, frames: [frame('a')] });
    const changed = boardOf({ ...base, frames: [frame('a'), frame('b', 99)] });
    for (const [mine, theirs] of [
      [removed, changed],
      [changed, removed],
    ]) {
      const out = mergeBoards(base, mine, theirs);
      expect(out.board.frames.find((f) => f.id === 'b')?.x).toBe(99);
      expect(out.clashes).toEqual([{ collection: 'frames', id: 'b' }]);
    }
  });

  it('counts the same field changed differently as a clash, and the value of the winner', () => {
    const mine = boardOf({ ...base, frames: [frame('a', 1), frame('b')] });
    const theirs = boardOf({ ...base, frames: [frame('a', 2), frame('b')] });
    const out = mergeBoards(base, mine, theirs);
    expect(out.clashes).toEqual([{ collection: 'frames', id: 'a', field: 'x' }]);
    expect(out.board.frames[0].x).toBe(2);
    expect(mergeBoards(base, mine, theirs, { keepMine: true }).board.frames[0].x).toBe(1);
  });

  it('is no clash when both made the same change', () => {
    const same = boardOf({ ...base, frames: [frame('a', 5), frame('b')] });
    expect(mergeBoards(base, same, same).clashes).toEqual([]);
  });

  it('with Keep both, a thing this side removed and the other changed stays removed', () => {
    const removed = boardOf({ ...base, frames: [frame('a')] });
    const changed = boardOf({ ...base, frames: [frame('a'), frame('b', 99)] });
    const out = mergeBoards(base, removed, changed, { keepMine: true });
    expect(ids(out.board.frames)).toEqual(['a']);
    expect(out.clashes).toHaveLength(1);
  });

  it('merges notes, documents and lines by id too', () => {
    const doc = (id: string, x: number) => ({ id, x, y: 0, slug: id, width: 100 });
    const b = boardOf({ ...base, docs: [doc('d', 0)], connectors: [line('c', 'a', 'b')] });
    const mine = boardOf({ ...b, notes: [note('n', 5)], docs: [doc('d', 0), doc('d2', 0)] });
    const theirs = boardOf({ ...b, docs: [doc('d', 8)], connectors: [{ ...line('c', 'a', 'b'), dash: true }] });
    const out = mergeBoards(b, mine, theirs);
    expect(out.clashes).toEqual([]);
    expect(out.board.notes[0].x).toBe(5);
    expect(out.board.docs?.map((d) => [d.id, d.x])).toEqual([
      ['d', 8],
      ['d2', 0],
    ]);
    expect(out.board.connectors[0].dash).toBe(true);
  });

  it('drops a line whose end is gone, and keeps one on open canvas', () => {
    const b = boardOf({ ...base, connectors: [] });
    const mine = boardOf({ ...b, connectors: [line('c1', 'a', 'b'), { ...line('c2', 'a', 'b'), to: { x: 1, y: 2 } }] });
    const theirs = boardOf({ ...b, frames: [frame('a')] });
    expect(ids(mergeBoards(b, mine, theirs).board.connectors)).toEqual(['c2']);
  });

  it('leaves docs absent when none of the three had any', () => {
    expect('docs' in mergeBoards(base, base, base).board).toBe(false);
  });

  it('merges headings by id and by field, like the other things on the board', () => {
    const b = boardOf({ ...base, headings: [heading('h1'), heading('h2'), heading('h3')] });
    const mine = boardOf({ ...b, headings: [heading('h1', 'Home', 5), heading('h2'), heading('h4')] });
    const theirs = boardOf({ ...b, headings: [heading('h1', 'Start', 0), heading('h2', 'Two'), heading('h3')] });
    const out = mergeBoards(b, mine, theirs);
    expect(out.clashes).toEqual([{ collection: 'headings', id: 'h1', field: 'text' }]);
    expect(out.board.headings).toEqual([heading('h1', 'Start', 5), heading('h2', 'Two'), heading('h4')]);
  });

  it('keeps a heading one side added, and keeps one the other changed after this side removed it', () => {
    const b = boardOf({ ...base, headings: [heading('h1')] });
    const mine = boardOf({ ...b, headings: [] });
    const theirs = boardOf({ ...b, headings: [heading('h1', 'Renamed'), heading('h2')] });
    const out = mergeBoards(b, mine, theirs);
    expect(out.board.headings).toEqual([heading('h1', 'Renamed'), heading('h2')]);
    expect(out.clashes).toEqual([{ collection: 'headings', id: 'h1' }]);
    expect(mergeBoards(b, mine, theirs, { keepMine: true }).board.headings).toEqual([heading('h2')]);
  });

  it('leaves headings absent when none of the three had any', () => {
    expect('headings' in mergeBoards(base, base, base).board).toBe(false);
  });
});
