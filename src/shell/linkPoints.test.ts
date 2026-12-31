import { describe, expect, it } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { endAtPoint, spotAtPoint, worldPointOf } from './linkPoints.ts';

const frame: FrameModel = { id: 'a', path: '/', device: 'Desktop', x: 100, y: 100 };
const board: Board = { frames: [frame], notes: [], connectors: [] };
const sizes = { a: { width: 400, height: 300 } };

describe('worldPointOf', () => {
  it('counts from the page corner, undoes the pan and zoom, and rounds', () => {
    const view = { x: 20, y: 10, z: 2 };
    expect(worldPointOf({ clientX: 150, clientY: 90 }, { left: 50, top: 30 }, view)).toEqual({ x: 40, y: 25 });
    expect(worldPointOf({ clientX: 51, clientY: 31 }, { left: 50, top: 30 }, { x: 0, y: 0, z: 3 })).toEqual({
      x: 0,
      y: 0,
    });
  });

  it('takes the window as the page with no page yet', () => {
    expect(worldPointOf({ clientX: 10, clientY: 20 }, undefined, { x: 0, y: 0, z: 1 })).toEqual({ x: 10, y: 20 });
  });
});

describe('endAtPoint', () => {
  it('is the point itself over empty canvas', () => {
    expect(endAtPoint(board, { x: 2000, y: 2000 }, sizes, {})).toEqual({ x: 2000, y: 2000 });
  });

  it('attaches to the screen under the point', () => {
    const end = endAtPoint(board, { x: 300, y: 250 }, sizes, {});
    expect(end).toMatchObject({ item: 'a' });
  });
});

describe('spotAtPoint', () => {
  it('names the place inside the screen, from its top left', () => {
    expect(spotAtPoint(board, { x: 300, y: 250 }, false, 1, sizes, {})).toEqual({ frameId: 'a', x: 200, y: 150 });
  });

  it('is nothing with Alt held, off a screen, or at its edge', () => {
    expect(spotAtPoint(board, { x: 300, y: 250 }, true, 1, sizes, {})).toBeNull();
    expect(spotAtPoint(board, { x: 2000, y: 2000 }, false, 1, sizes, {})).toBeNull();
    expect(spotAtPoint(board, { x: 101, y: 250 }, false, 1, sizes, {})).toBeNull();
  });
});
