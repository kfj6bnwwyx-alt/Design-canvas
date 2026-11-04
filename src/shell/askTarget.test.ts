import { describe, expect, it } from 'vitest';
import { askSpot, askTarget } from './askTarget.ts';
import type { Board } from './board.ts';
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
    expect(askSpot({ x: 900, y: 0, width: 300, height: 5000 }, view, stage)).toEqual({ left: 608, top: 632 });
    expect(askSpot({ x: -900, y: -900, width: 10, height: 10 }, view, stage)).toEqual({ left: 12, top: 12 });
  });
});
