import { describe, expect, it } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import type { Selection } from './selection.ts';
import { selectedIn } from './useLayersTab.ts';

const frame: FrameModel = { id: 'f', path: '/', device: 'Laptop', x: 100, y: 50, height: 800 };
const board: Board = { frames: [frame], notes: [], connectors: [] };
const element = (y: number, snapshot?: true) =>
  ({
    kind: 'element',
    frameId: 'f',
    el: { id: 'e1', rect: { x: 10, y, width: 30, height: 20 } },
    ...(snapshot && { snapshot }),
  }) as unknown as Selection;

describe('selectedIn', () => {
  it('is the element with its box on the board', () => {
    expect(selectedIn(element(40), board, {}, frame)).toEqual({
      id: 'e1',
      box: { x: 110, y: 90, width: 30, height: 20 },
    });
  });

  it('is at the screen’s edge for one scrolled out of it', () => {
    expect(selectedIn(element(3000), board, {}, frame)?.box).toEqual({ x: 110, y: 850, width: 30, height: 0 });
  });

  it('is nothing for a screen selected, or an element of a last-seen snapshot', () => {
    expect(selectedIn({ kind: 'frame', id: 'f' }, board, {}, frame)).toBeNull();
    expect(selectedIn(element(40, true), board, {}, frame)).toBeNull();
  });
});
