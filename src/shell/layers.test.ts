import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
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

describe('the Documents layer', () => {
  const withDoc: Board = { ...board, docs: [{ id: 'd', x: 0, y: 0, slug: 'brief', width: 360 }] };

  it('hides documents’ cards on their own', () => {
    expect(visibleBoard(withDoc, { ...ALL_LAYERS, docs: false }).docs).toEqual([]);
    expect(visibleBoard(withDoc, { ...ALL_LAYERS, notes: false }).docs).toEqual(withDoc.docs);
  });

  it('leaves a board without documents without the field', () => {
    expect('docs' in visibleBoard(board, { ...ALL_LAYERS, docs: false })).toBe(false);
  });

  it('is remembered', () => {
    expect(parseLayers({ docs: false })).toEqual({ ...ALL_LAYERS, docs: false });
  });
});

describe('the Headings layer', () => {
  const withHeading: Board = { ...board, headings: [{ id: 'h', x: 0, y: 0, text: 'Main site', size: 'm' }] };

  it('hides headings on their own, and nothing else', () => {
    const hidden = visibleBoard(withHeading, { ...ALL_LAYERS, headings: false });
    expect(hidden.headings).toEqual([]);
    expect(hidden.notes).toEqual(withHeading.notes);
    expect(visibleBoard(withHeading, { ...ALL_LAYERS, notes: false }).headings).toEqual(withHeading.headings);
  });

  it('leaves a board without headings without the field', () => {
    expect('headings' in visibleBoard(board, { ...ALL_LAYERS, headings: false })).toBe(false);
  });

  it('is remembered, and an older saved setting shows them', () => {
    expect(parseLayers({ headings: false })).toEqual({ ...ALL_LAYERS, headings: false });
    expect(parseLayers({ notes: false }).headings).toBe(true);
  });
});
