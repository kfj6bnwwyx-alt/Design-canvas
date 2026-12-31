import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { canConnect, connectorLine } from './connectors.ts';
import { DEFAULT_DEVICE } from './viewport.ts';

const board: Board = {
  frames: [{ id: 'f', path: '/', device: DEFAULT_DEVICE.name, x: 1000, y: 0 }],
  notes: [
    { id: 's', x: 0, y: 0, runs: [{ text: 'Too ' }, { text: 'tight', bold: true }] },
    { id: 'n', x: 0, y: 500, runs: [] },
  ],
  connectors: [],
};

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

  it('ends on an element in view, by the side facing the other end, whatever side the end was fixed to', () => {
    const box = { x: 1100, y: 300, width: 80, height: 40, angle: 0 };
    const line = connectorLine(
      board,
      { from: { item: 'f', side: 'top' }, to: { x: 400, y: 320 } },
      {},
      {},
      { from: box },
    );
    expect(line?.a).toEqual({ x: 1100, y: 320 });
    expect(line?.fromSide).toBe('left');
  });

  it('is null when a thing it needs is gone', () => {
    expect(connectorLine(board, { from: { item: 'gone' }, to: { x: 1, y: 1 } }, {}, {})).toBeNull();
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
