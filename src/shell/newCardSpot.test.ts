import { describe, expect, it } from 'vitest';
import { type Board, NOTE_SIZE } from '../model/board.ts';
import { boxesOverlap, itemBoxes, noteBox } from '../model/freeSpace.ts';
import { DOC_HEIGHT } from '../model/shapes.ts';
import { freeDocAt, freeNoteAt } from './newCardSpot.ts';

const sizes = { s1: { width: 1280, height: 800 } };
const board = {
  frames: [{ id: 's1', path: '/', device: 'Laptop', x: 0, y: 0 }],
  notes: [],
  connectors: [],
  docs: [],
} as unknown as Board;

describe('freeNoteAt', () => {
  it('keeps a spot that is clear', () => {
    expect(freeNoteAt(board, sizes, {}, 2000, 100)).toEqual({ x: 2000, y: 100 });
  });
  it('leaves a note wholly on a screen where it is wanted', () => {
    expect(freeNoteAt(board, sizes, {}, 400, 300)).toEqual({ x: 400, y: 300 });
  });
  it('moves a note off the edge of a screen and off another note', () => {
    const at = freeNoteAt(board, sizes, {}, 1270, 100);
    const box = noteBox({ id: '', x: at.x, y: at.y, runs: [] }, NOTE_SIZE.height);
    expect(itemBoxes(board, sizes).some((b) => boxesOverlap(box, b))).toBe(false);
    const second = { ...board, notes: [{ id: 'n', x: at.x, y: at.y, runs: [] }] } as Board;
    const next = freeNoteAt(second, sizes, {}, at.x, at.y);
    const nextBox = noteBox({ id: '', x: next.x, y: next.y, runs: [] }, NOTE_SIZE.height);
    expect(boxesOverlap(nextBox, noteBox(second.notes[0], NOTE_SIZE.height))).toBe(false);
  });
});

describe('freeDocAt', () => {
  it('moves a card off a note', () => {
    const withNote = { ...board, notes: [{ id: 'n', x: 3000, y: 100, runs: [] }] } as Board;
    const at = freeDocAt(withNote, sizes, {}, 3000, 100, 360);
    const box = { x: at.x, y: at.y, width: 360, height: DOC_HEIGHT };
    expect(boxesOverlap(box, noteBox(withNote.notes[0], NOTE_SIZE.height))).toBe(false);
  });
});
