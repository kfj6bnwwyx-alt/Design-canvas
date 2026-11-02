import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { ALL_LAYERS, parseLayers, visibleBoard } from './layers.ts';

const board: Board = {
  frames: [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }],
  notes: [{ id: 'n', x: 0, y: 0, runs: [] }],
  connectors: [{ id: 'c', from: { item: 'n' }, to: { item: 'f' }, arrow: 'end', dash: false }],
};

describe('visibleBoard', () => {
  it('draws everything by default', () => {
    expect(visibleBoard(board, ALL_LAYERS)).toEqual(board);
  });

  it('leaves out what is hidden, and always keeps the screens', () => {
    const noNotes = visibleBoard(board, { ...ALL_LAYERS, notes: false });
    expect(noNotes.notes).toEqual([]);
    expect(noNotes.frames).toEqual(board.frames);
    const noLines = visibleBoard(board, { ...ALL_LAYERS, connectors: false });
    expect(noLines.connectors).toEqual([]);
    expect(noLines.notes).toEqual(board.notes);
  });
});

describe('parseLayers', () => {
  it('shows anything not explicitly hidden', () => {
    expect(parseLayers(null)).toEqual(ALL_LAYERS);
    expect(parseLayers({ notes: 'no', comments: 0 })).toEqual(ALL_LAYERS);
    expect(parseLayers({ notes: false })).toEqual({ ...ALL_LAYERS, notes: false });
  });
});
