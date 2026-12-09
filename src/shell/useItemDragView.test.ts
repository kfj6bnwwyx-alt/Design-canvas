import { describe, expect, it } from 'vitest';
import { dragStyle } from './useItemDragView.ts';

describe('dragStyle', () => {
  it('moves a dragged thing by a transform on a layer of its own, keeping what it has besides', () => {
    expect(dragStyle({ x: 110, y: 40 }, 100, 50)).toEqual({
      transform: 'translate(10px, -10px)',
      willChange: 'transform',
    });
    expect(dragStyle({ x: 110, y: 40 }, 100, 50, 'rotate(-5deg)').transform).toBe(
      'translate(10px, -10px) rotate(-5deg)',
    );
  });

  it('leaves alone what is not dragged, or already where it is drawn', () => {
    expect(dragStyle(null, 100, 50)).toEqual({});
    expect(dragStyle({ x: 100, y: 50 }, 100, 50, 'rotate(-5deg)')).toEqual({ transform: 'rotate(-5deg)' });
  });
});
