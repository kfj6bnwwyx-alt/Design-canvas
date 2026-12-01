import { describe, expect, it } from 'vitest';
import { isDrag } from './panGesture.ts';

describe('isDrag', () => {
  it('tells a click from a drag', () => {
    expect(isDrag({ x: 10, y: 10 }, { x: 11, y: 11 })).toBe(false);
    expect(isDrag({ x: 10, y: 10 }, { x: 10, y: 14 })).toBe(true);
    expect(isDrag({ x: 10, y: 10 }, { x: 3, y: 10 })).toBe(true);
  });
});
