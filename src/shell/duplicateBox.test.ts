import { describe, expect, it } from 'vitest';
import { type Board, NOTE_SIZE } from '../model/board.ts';
import { noteBox } from '../model/freeSpace.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { duplicateBox } from './duplicateBox.ts';

const frame = { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 };
const board = { frames: [frame], notes: [], connectors: [] } as unknown as Board;

describe('duplicateBox', () => {
  it("is a note's copy as tall as the note is drawn, not the default", () => {
    const copy = { kind: 'note' as const, note: { id: 'n2', x: 10, y: 500, runs: [] } };
    const box = duplicateBox(copy, { kind: 'note', id: 'n1' }, board, {}, { n1: 600 });
    expect(box).toEqual(noteBox(copy.note, 600));
    expect(box.height).toBeGreaterThan(noteBox(copy.note, NOTE_SIZE.height).height);
  });

  it('is the default height for a note not measured yet', () => {
    const copy = { kind: 'note' as const, note: { id: 'n2', x: 10, y: 500, runs: [] } };
    expect(duplicateBox(copy, { kind: 'note', id: 'n1' }, board, {}, {})).toEqual(noteBox(copy.note, NOTE_SIZE.height));
  });

  it("is a screen's copy as large as the screen is measured, with room for its label", () => {
    const copy = { kind: 'frame' as const, frame: { ...frame, id: 'f2', x: 2000, y: 40 } };
    const box = duplicateBox(copy, { kind: 'frame', id: 'f1' }, board, { f1: { width: 1000, height: 3000 } }, {});
    expect(box).toEqual({ x: 2000, y: 40 - LABEL_SPACE, width: 1000, height: 3000 + LABEL_SPACE });
  });
});
