import { describe, expect, it } from 'vitest';
import { type Board, NOTE_SIZE } from './board.ts';
import { noteBox } from './freeSpace.ts';
import { wantedSpot } from './noteCommands.ts';
import { DOC_HEIGHT } from './shapes.ts';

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
