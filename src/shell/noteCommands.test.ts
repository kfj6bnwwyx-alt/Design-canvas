import { describe, expect, it } from 'vitest';
import { type Board, NOTE_SIZE } from '../model/board.ts';
import { noteBox } from '../model/freeSpace.ts';
import { DOC_HEIGHT } from '../model/shapes.ts';
import { freeNoteAt } from './newCardSpot.ts';
import { placedAt, wantedSpot } from './noteCommands.ts';

const board: Board = {
  frames: [{ id: 'f1', path: '/orders', device: 'Laptop', x: 100, y: 40 }],
  notes: [
    { id: 'n1', x: 2000, y: 100, runs: [] },
    { id: 'n2', x: 3000, y: 100, runs: [], hiddenFromAI: true },
  ],
  connectors: [],
  docs: [
    { id: 'd1', x: 4000, y: 200, slug: 'brief', width: 360 },
    { id: 'd2', x: 5000, y: 200, slug: 'secret', width: 360, hiddenFromAI: true },
  ],
};
const sizes = { f1: { width: 1000, height: 700 } };
const origin = { x: 0, y: 0 };

describe('wantedSpot', () => {
  it('centres a note on the middle of the view when it is about nothing', () => {
    expect(wantedSpot(board, {}, undefined, { x: 500, y: 300 })).toEqual({ x: 380, y: 240 });
  });

  it('goes beside the screen it is about, at the top, or below it, at the left', () => {
    expect(wantedSpot(board, sizes, { page: '/orders' }, origin)).toEqual({ x: 1140, y: 40 });
    expect(wantedSpot(board, sizes, { page: '/orders', side: 'right' }, origin)).toEqual({ x: 1140, y: 40 });
    expect(wantedSpot(board, sizes, { page: '/orders', side: 'below' }, origin)).toEqual({ x: 100, y: 780 });
  });

  it('goes below a screen by the height the page has been fitted to', () => {
    expect(
      wantedSpot(board, { f1: { width: 1000, height: 2400 } }, { page: '/orders', side: 'below' }, origin),
    ).toEqual({
      x: 100,
      y: 2480,
    });
  });

  it('says so when no screen shows the page', () => {
    expect(wantedSpot(board, {}, { page: '/nowhere' }, origin)).toHaveProperty('error');
    expect(wantedSpot(board, {}, { page: '/orders', device: 'Mobile' }, origin)).toHaveProperty('error');
  });

  it('goes beside another note, level with it, or below it, in line with it', () => {
    const box = noteBox(board.notes[0], NOTE_SIZE.height);
    expect(wantedSpot(board, sizes, { note: 'n1' }, origin)).toEqual({ x: box.x + box.width + 40, y: 100 });
    expect(wantedSpot(board, sizes, { note: 'n1', side: 'below' }, origin)).toEqual({
      x: 2000,
      y: box.y + box.height + 40,
    });
  });

  it('goes by how tall a note has grown, when the stage has measured it', () => {
    const tall = noteBox(board.notes[0], 400);
    expect(wantedSpot(board, sizes, { note: 'n1', side: 'below' }, origin, { n1: 400 })).toEqual({
      x: 2000,
      y: tall.y + tall.height + 40,
    });
  });

  it('goes beside a document’s card, or below it, by its height', () => {
    expect(wantedSpot(board, sizes, { doc: 'brief' }, origin)).toEqual({ x: 4400, y: 200 });
    expect(wantedSpot(board, sizes, { doc: 'brief', side: 'below' }, origin)).toEqual({
      x: 4000,
      y: 200 + DOC_HEIGHT + 40,
    });
    expect(wantedSpot(board, sizes, { doc: 'brief', side: 'below' }, origin, { d1: 900 })).toEqual({
      x: 4000,
      y: 1140,
    });
  });

  it('says so for a note or a card that is not there, or is kept from Claude', () => {
    expect(wantedSpot(board, sizes, { note: 'n9' }, origin)).toHaveProperty('error');
    expect(wantedSpot(board, sizes, { note: 'n2' }, origin)).toHaveProperty('error');
    expect(wantedSpot(board, sizes, { doc: 'nothing' }, origin)).toHaveProperty('error');
    expect(wantedSpot(board, sizes, { doc: 'secret' }, origin)).toHaveProperty('error');
  });
});

describe('wantedSpot at a point', () => {
  it('is the screen corner plus the offset, before near and the view', () => {
    const point = { page: '/orders', x: 30, y: -60 };
    expect(wantedSpot(board, sizes, undefined, { x: 9, y: 9 }, {}, point)).toEqual({ x: 130, y: -20 });
  });

  it('counts from the screen at the size asked for, and says when there is none', () => {
    expect(wantedSpot(board, sizes, undefined, origin, {}, { page: '/nowhere', x: 0, y: 0 })).toHaveProperty('error');
    expect(
      wantedSpot(board, sizes, undefined, origin, {}, { page: '/orders', device: 'Mobile', x: 0, y: 0 }),
    ).toHaveProperty('error');
  });

  it('follows the screen when it moves, as a line end does', () => {
    const moved = { ...board, frames: [{ ...board.frames[0], x: 600, y: 0 }] };
    expect(wantedSpot(moved, sizes, undefined, origin, {}, { page: '/orders', x: 10, y: 10 })).toEqual({
      x: 610,
      y: 10,
    });
  });
});

describe('the spot a note at a point lands on', () => {
  const spotOf = (b: Board, x: number, y: number) => freeNoteAt(b, sizes, {}, x, y);

  it('is the point itself when it is free, on a screen or off it', () => {
    expect(spotOf(board, 400, 300)).toEqual({ x: 400, y: 300 });
    expect(spotOf(board, 1400, 300)).toEqual({ x: 1400, y: 300 });
  });

  it('is somewhere else, clear of the note there, when the spot is taken', () => {
    const taken = { ...board, notes: [{ id: 'n3', x: 400, y: 300, runs: [] }] };
    const at = spotOf(taken, 400, 300);
    expect(at).not.toEqual({ x: 400, y: 300 });
    expect(placedAt({ page: '/orders', x: 300, y: 260 }, { x: 400, y: 300 }, at)).toBeDefined();
  });

  it('is off a screen’s edge when the note would straddle it', () => {
    // The screen spans x 100 to 1100.
    const at = spotOf(board, 1050, 300);
    const box = noteBox({ id: '', x: at.x, y: at.y, runs: [] }, NOTE_SIZE.height);
    const straddles = box.x < 1100 && box.x + box.width > 1100 && box.y < 740 && box.y + box.height > 40;
    expect(straddles).toBe(false);
  });
});

describe('a point past the board’s end', () => {
  const at = (x: number, y: number) => wantedSpot(board, sizes, undefined, origin, {}, { page: '/orders', x, y });

  it('is refused, on every side, since the board could not hold the note', () => {
    expect(at(999_700, 0)).toHaveProperty('error');
    expect(at(0, 999_900)).toHaveProperty('error');
    expect(at(-1_000_101, 0)).toHaveProperty('error');
    expect(at(0, -1_000_041)).toHaveProperty('error');
  });

  it('is kept up to the last place that holds the note', () => {
    expect(at(999_660, 0)).toEqual({ x: 999_760, y: 40 });
    expect(at(-1_000_100, -1_000_040)).toEqual({ x: -1_000_000, y: -1_000_000 });
  });
});

describe('placedAt', () => {
  it('says nothing for a note where it was asked for', () => {
    expect(placedAt({ page: '/a', x: 5, y: 6 }, { x: 100, y: 100 }, { x: 100, y: 100 })).toBeUndefined();
  });
  it('gives the offset the note went to, from the same screen corner', () => {
    expect(placedAt({ page: '/a', x: 5, y: 6 }, { x: 100, y: 100 }, { x: 160, y: 90 })).toEqual({ x: 65, y: -4 });
  });
});
