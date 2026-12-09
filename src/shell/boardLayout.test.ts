import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { boundsOf } from './boardLayout.ts';
import { DOC_HEIGHT } from './shapes.ts';

describe('boundsOf with documents', () => {
  const board: Board = {
    frames: [],
    notes: [],
    docs: [{ id: 'd', x: 100, y: 50, slug: 'brief', width: 400 }],
    connectors: [],
  };

  it('counts a card at its width and measured height', () => {
    expect(boundsOf(board, {}, { d: 600 })).toEqual({ x: 100, y: 50, width: 400, height: 600 });
  });

  it('counts an unmeasured card at a default height', () => {
    expect(boundsOf(board, {})?.height).toBe(DOC_HEIGHT);
  });
});
