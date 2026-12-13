import { describe, expect, it } from 'vitest';
import type { Board } from '../../src/shell/board.ts';
import { withFittedHeights } from './fitted.ts';

const frame = (id: string, extra: object = {}) => ({ id, path: `/${id}`, device: 'Mobile', x: 0, y: 0, ...extra });
const board = (...frames: ReturnType<typeof frame>[]) => ({ version: 2, frames, notes: [], connectors: [] }) as Board;

describe('withFittedHeights', () => {
  it('gives a screen the height its page measured', () => {
    const fitted = withFittedHeights(board(frame('a')), { a: { path: '/a', height: 1234 } });
    expect(fitted.frames[0].height).toBe(1234);
  });

  it('leaves a height of its own, a page that has moved on, and one that cannot be fitted', () => {
    const fitted = withFittedHeights(
      board(frame('own', { height: 600 }), frame('moved'), frame('window'), frame('none')),
      {
        own: { path: '/own', height: 1000 },
        moved: { path: '/elsewhere', height: 1000 },
        window: { path: '/window', height: null },
      },
    );
    expect(fitted.frames.map((f) => f.height)).toEqual([600, undefined, undefined, undefined]);
  });
});
