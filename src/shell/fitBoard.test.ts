import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { boundsOf } from '../model/boardLayout.ts';
import { headingBoxAt } from '../model/headings.ts';
import type { Box } from '../model/viewport.ts';
import { fitRect } from '../model/viewport.ts';
import { fitBoard } from './fitBoard.ts';

const frames = Array.from({ length: 20 }, (_, i) => ({ id: `f${i}`, path: '/', device: 'Desktop', x: i * 1400, y: 0 }));
const plain: Board = { frames, notes: [], connectors: [] };
const fitting = (b: Box) => fitRect(b, 1000, 700, 40, 1);

describe('fitBoard', () => {
  it('is exactly today’s fit for a board with no headings', () => {
    expect(fitBoard(plain, {}, fitting)).toEqual(fitting(boundsOf(plain, {}) as Box));
  });

  it('keeps a right-aligned large heading in the window at the zoom it gives', () => {
    const heading = { id: 'h1', x: -80, y: 0, text: 'Marketing site', size: 'l' as const, align: 'right' as const };
    const board: Board = { ...plain, headings: [heading] };
    const v = fitBoard(board, {}, fitting);
    expect(v).not.toBeNull();
    if (!v) return;
    const box = headingBoxAt(heading, v.z);
    expect(box.x * v.z + v.x).toBeGreaterThanOrEqual(-1);
    expect(v.z).toBeLessThan(fitting(boundsOf(board, {}) as Box).z);
  });
});
