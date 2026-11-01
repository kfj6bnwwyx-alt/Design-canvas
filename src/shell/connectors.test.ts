import { describe, expect, it } from 'vitest';
import { type Board, NOTE_ANGLE, NOTE_SIZE } from './board.ts';
import {
  boardNotes,
  canConnect,
  connectorLine,
  facingSide,
  itemAt,
  nearestSide,
  type Shape,
  shapeOf,
  sidePoint,
} from './connectors.ts';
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

describe('connectorLine', () => {
  it('runs from the middle of the side facing the other end', () => {
    const toPoint = connectorLine(board, { from: { item: 'f' }, to: { x: 400, y: 200 } }, {}, {});
    expect(toPoint?.b).toEqual({ x: 400, y: 200 });
    expect(toPoint?.a).toEqual({ x: 1000, y: DEFAULT_DEVICE.height / 2 });
  });

  it('stays on the side an end was attached to, even with the other end elsewhere', () => {
    const line = connectorLine(board, { from: { item: 'f', side: 'top' }, to: { x: 400, y: 200 } }, {}, {});
    expect(line?.a).toEqual({ x: 1000 + DEFAULT_DEVICE.width / 2, y: 0 });
  });

  it('follows the thing it is attached to', () => {
    const moved = { ...board, frames: [{ ...board.frames[0], x: 1200 }] };
    const line = connectorLine(moved, { from: { item: 'f', side: 'left' }, to: { x: 0, y: 0 } }, {}, {});
    expect(line?.a.x).toBe(1200);
  });

  it('is null when a thing it needs is gone', () => {
    expect(connectorLine(board, { from: { item: 'gone' }, to: { x: 1, y: 1 } }, {}, {})).toBeNull();
  });
});

describe('boardNotes', () => {
  const names = [{ name: 'Home · / · Laptop', kind: 'screen' as const, page: '/', device: 'Laptop', frameId: 'f' }];

  it('describes notes with bold marked, and lines by what they attach to', () => {
    const out = boardNotes(
      {
        ...board,
        connectors: [
          {
            id: 'c',
            from: { item: 's', side: 'right' },
            to: { item: 'f', side: 'left' },
            arrow: 'end',
            dash: false,
            label: 'see',
          },
          { id: 'd', from: { x: 1, y: 2 }, to: { item: 'n' }, arrow: 'none', dash: true },
        ],
      },
      names,
    );
    expect(out.notes[0]).toEqual({ id: 's', text: 'Too **tight**' });
    expect(out.lines).toEqual([
      {
        id: 'c',
        from: { note: 's', side: 'right' },
        to: { screen: 'Home · / · Laptop', page: '/', side: 'left' },
        arrow: 'end',
        label: 'see',
      },
      { id: 'd', from: { point: { x: 1, y: 2 } }, to: { note: 'n' }, arrow: 'none' },
    ]);
  });

  it('says which screen a note is laid over', () => {
    const over = { ...board, notes: [{ id: 'o', x: 1100, y: 100, runs: [] }] };
    expect(boardNotes(over, names).notes[0].over).toEqual({ screen: 'Home · / · Laptop', page: '/' });
  });
});

describe('canConnect', () => {
  it('refuses a thing to itself and a stray click on empty canvas', () => {
    expect(canConnect({ item: 'a' }, { item: 'a' })).toBe(false);
    expect(canConnect({ x: 0, y: 0 }, { x: 2, y: 2 })).toBe(false);
  });

  it('takes two things, a thing and a point, or a real drag', () => {
    expect(canConnect({ item: 'a' }, { item: 'b' })).toBe(true);
    expect(canConnect({ item: 'a' }, { x: 0, y: 0 })).toBe(true);
    expect(canConnect({ x: 0, y: 0 }, { x: 40, y: 0 })).toBe(true);
  });
});
