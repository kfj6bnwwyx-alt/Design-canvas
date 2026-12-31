import { describe, expect, it } from 'vitest';
import { type Board, NOTE_ANGLE, NOTE_SIZE } from './board.ts';
import { DOC_HEIGHT, facingSide, itemAt, nearestSide, type Shape, shapeOf, sideAt, sidePoint } from './shapes.ts';
import { DEFAULT_DEVICE } from './viewport.ts';

const board: Board = {
  frames: [{ id: 'f', path: '/', device: DEFAULT_DEVICE.name, x: 1000, y: 0 }],
  notes: [
    { id: 's', x: 0, y: 0, runs: [{ text: 'Too ' }, { text: 'tight', bold: true }] },
    { id: 'n', x: 0, y: 500, runs: [] },
  ],
  connectors: [],
};

describe('sides', () => {
  const box: Shape = { x: 0, y: 0, width: 100, height: 40, angle: 0 };

  it('finds the middle of each side', () => {
    expect(sidePoint(box, 'top')).toEqual({ x: 50, y: 0 });
    expect(sidePoint(box, 'right')).toEqual({ x: 100, y: 20 });
    expect(sidePoint(box, 'bottom')).toEqual({ x: 50, y: 40 });
    expect(sidePoint(box, 'left')).toEqual({ x: 0, y: 20 });
  });

  it('follows a tilt', () => {
    const p = sidePoint({ ...box, angle: 90 }, 'right');
    expect(p.x).toBeCloseTo(50);
    expect(p.y).toBeCloseTo(70);
  });

  it('picks the side a point is nearest', () => {
    expect(nearestSide(box, { x: 50, y: 5 })).toBe('top');
    expect(nearestSide(box, { x: 95, y: 20 })).toBe('right');
    expect(nearestSide(box, { x: 50, y: 39 })).toBe('bottom');
    expect(nearestSide(box, { x: 2, y: 20 })).toBe('left');
  });

  it('leaves the middle of a thing to whichever side faces the other end', () => {
    expect(sideAt(box, { x: 50, y: 20 })).toBeUndefined();
    expect(sideAt(box, { x: 95, y: 20 })).toBe('right');
  });

  it('picks the side facing a point', () => {
    expect(facingSide(box, { x: 500, y: 20 })).toBe('right');
    expect(facingSide(box, { x: -500, y: 20 })).toBe('left');
    expect(facingSide(box, { x: 50, y: -500 })).toBe('top');
    expect(facingSide(box, { x: 50, y: 500 })).toBe('bottom');
  });
});

describe('itemAt', () => {
  it('finds what is at a point, on top first', () => {
    expect(itemAt(board, { x: 120, y: 60 }, {}, {})).toBe('s');
    expect(itemAt(board, { x: 1010, y: 10 }, {}, {})).toBe('f');
    expect(itemAt(board, { x: -500, y: -500 }, {}, {})).toBeNull();
    const stacked = { ...board, notes: [{ id: 'n', x: 0, y: 0, runs: [] }] };
    expect(itemAt(stacked, { x: 100, y: 60 }, {}, {})).toBe('n');
  });

  it('uses the tilted outline of a note, and its measured height', () => {
    const s = shapeOf(board, 'n', {}, {});
    expect(s?.angle).toBe(NOTE_ANGLE);
    // The untilted top-left corner swings out of the note.
    expect(itemAt(board, { x: 2, y: 502 }, {}, {})).toBeNull();
    const below = { x: NOTE_SIZE.width / 2, y: 500 + NOTE_SIZE.height + 40 };
    expect(itemAt(board, below, {}, {})).toBeNull();
    expect(itemAt(board, below, {}, { n: NOTE_SIZE.height + 120 })).toBe('n');
  });
});

describe('a document card', () => {
  const withDoc: Board = { ...board, docs: [{ id: 'd', x: 1000, y: 0, slug: 'brief', width: 300 }] };

  it('is upright, at its width, and measured or else a default height', () => {
    expect(shapeOf(withDoc, 'd', {}, {})).toEqual({ x: 1000, y: 0, width: 300, height: DOC_HEIGHT, angle: 0 });
    expect(shapeOf(withDoc, 'd', {}, { d: 500 })?.height).toBe(500);
  });

  it('sits over screens and under notes', () => {
    expect(itemAt(withDoc, { x: 1010, y: 10 }, {}, {})).toBe('d');
    expect(itemAt(withDoc, { x: 1010, y: DOC_HEIGHT + 10 }, {}, {})).toBe('f');
    const covered = { ...withDoc, notes: [{ id: 'n', x: 1000, y: 0, runs: [] }] };
    expect(itemAt(covered, { x: 1100, y: 60 }, {}, {})).toBe('n');
  });
});
