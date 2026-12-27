import { describe, expect, it } from 'vitest';
import { FingerScroll } from './stepDrag.ts';

describe('FingerScroll', () => {
  it('scrolls by as far as the finger has gone since it was last heard, the page following it', () => {
    const drag = new FingerScroll();
    drag.down(1, 300);
    expect(drag.move(1, 260)).toBe(40);
    expect(drag.move(1, 280)).toBe(-20);
  });

  it('does nothing for a pointer that never went down, or has lifted', () => {
    const drag = new FingerScroll();
    expect(drag.move(1, 10)).toBe(0);
    drag.down(1, 300);
    drag.up(1);
    expect(drag.move(1, 200)).toBe(0);
  });

  it('is off while two fingers are down, which is a pinch', () => {
    const drag = new FingerScroll();
    drag.down(1, 300);
    drag.down(2, 300);
    expect(drag.move(1, 100)).toBe(0);
    drag.up(2);
    expect(drag.move(1, 50)).toBe(0);
  });
});
