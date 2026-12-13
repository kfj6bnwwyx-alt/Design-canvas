import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { wantedSpot } from './noteCommands.ts';

const board: Board = {
  frames: [{ id: 'f1', path: '/orders', device: 'Laptop', x: 100, y: 40 }],
  notes: [],
  connectors: [],
};

describe('wantedSpot', () => {
  it('centres a note on the middle of the view when it is about no screen', () => {
    expect(wantedSpot(board, {}, undefined, { x: 500, y: 300 })).toEqual({ x: 380, y: 240 });
  });

  it('goes beside the screen it is about, at the top', () => {
    const spot = wantedSpot(board, { f1: { width: 1000, height: 700 } }, { page: '/orders' }, { x: 0, y: 0 });
    expect(spot).toEqual({ x: 1140, y: 40 });
  });

  it('says so when no screen shows the page', () => {
    expect(wantedSpot(board, {}, { page: '/nowhere' }, { x: 0, y: 0 })).toHaveProperty('error');
    expect(wantedSpot(board, {}, { page: '/orders', device: 'Mobile' }, { x: 0, y: 0 })).toHaveProperty('error');
  });
});
