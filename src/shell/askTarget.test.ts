import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { askIconSpot, askSpot, askTarget, pointerOnSelection } from './askTarget.ts';
import type { Selection } from './selection.ts';

const board: Board = {
  frames: [{ id: 'f', path: '/orders', device: 'Tablet', x: 0, y: 0, name: 'Orders' }],
  notes: [],
  connectors: [],
};

describe('askTarget', () => {
  it('is the selected screen', () => {
    expect(askTarget({ kind: 'frame', id: 'f' }, board)).toEqual({ page: '/orders', device: 'Tablet', name: 'Orders' });
  });

  it('is an element with the screen it is in', () => {
    const el = { selector: '.card', text: 'Hi', html: '<div class="card">Hi</div>' };
    const selection = { kind: 'element', frameId: 'f', el } as unknown as Selection;
    expect(askTarget(selection, board)?.element).toEqual(el);
    expect(askTarget(selection, board)?.name).toBe('Orders');
  });

  it('carries a height someone set, and none for a screen that follows its page', () => {
    const tall = { ...board, frames: board.frames.map((f) => ({ ...f, height: 640 })) };
    expect(askTarget({ kind: 'frame', id: 'f' }, tall)?.height).toBe(640);
    expect(askTarget({ kind: 'frame', id: 'f' }, board)).not.toHaveProperty('height');
  });

  it('is nothing for a note or no selection', () => {
    expect(askTarget({ kind: 'note', id: 'n' }, board)).toBeNull();
    expect(askTarget(null, board)).toBeNull();
  });
});

describe('askSpot', () => {
  const stage = { width: 1000, height: 800 };
  const view = { x: 0, y: 0, z: 1 };

  it('sits just under what it is about', () => {
    expect(askSpot({ x: 100, y: 50, width: 300, height: 200 }, view, stage)).toEqual({ left: 100, top: 260 });
  });

  it('follows the camera', () => {
    const spot = askSpot({ x: 100, y: 50, width: 300, height: 200 }, { x: 20, y: 10, z: 0.5 }, stage);
    expect(spot).toEqual({ left: 70, top: 145 });
  });

  it('stays on screen when the bottom edge is out of view', () => {
    expect(askSpot({ x: 900, y: 0, width: 300, height: 5000 }, view, stage, 96)).toEqual({ left: 608, top: 632 });
    expect(askSpot({ x: -900, y: -900, width: 10, height: 10 }, view, stage)).toEqual({ left: 12, top: 12 });
  });

  it('moves up as it grows, so what is typed stays on screen', () => {
    const box = { x: 900, y: 0, width: 300, height: 5000 };
    expect(askSpot(box, view, stage, 200).top).toBe(askSpot(box, view, stage, 96).top - 104);
  });
});

describe('pointerOnSelection', () => {
  const frame = { kind: 'frame', id: 'f1' } as Selection;
  const element = { kind: 'element', frameId: 'f1' } as Selection;

  it('a screen counts anywhere on its page', () => {
    expect(pointerOnSelection(frame, { frameId: 'f1', selection: false })).toBe(true);
    expect(pointerOnSelection(frame, { frameId: 'f2', selection: false })).toBe(false);
  });

  it('an element only when the pointer is on it', () => {
    expect(pointerOnSelection(element, { frameId: 'f1', selection: true })).toBe(true);
    expect(pointerOnSelection(element, { frameId: 'f1', selection: false })).toBe(false);
    expect(pointerOnSelection(element, { frameId: 'f2', selection: true })).toBe(false);
  });

  it('nothing without a selection or a pointer', () => {
    expect(pointerOnSelection(null, { frameId: 'f1', selection: true })).toBe(false);
    expect(pointerOnSelection(frame, null)).toBe(false);
  });
});

describe('askIconSpot', () => {
  const view = { x: 0, y: 0, z: 1 };
  const stage = { width: 1000, height: 800 };

  it('sits inside the top right corner', () => {
    expect(askIconSpot({ x: 100, y: 100, width: 200, height: 100 }, view, stage)).toEqual({ left: 274, top: 104 });
  });

  it('goes above what is too small to hold it', () => {
    expect(askIconSpot({ x: 100, y: 100, width: 200, height: 20 }, view, stage).top).toBe(74);
  });

  it('stays on screen', () => {
    expect(askIconSpot({ x: 900, y: -500, width: 900, height: 100 }, view, stage)).toEqual({ left: 966, top: 12 });
  });
});
