import { describe, expect, it } from 'vitest';
import { leftInset } from './insets.ts';

const stage = { left: 100, top: 0, right: 1300, bottom: 900 };

describe('leftInset', () => {
  it('reaches from the stage edge to the far side of the cover, and a gap more', () => {
    // The outline: 12 in from the edge, 252 wide.
    expect(leftInset(stage, { left: 112, top: 44, right: 364, bottom: 560 }, 8)).toBe(364 - 100 + 8);
  });

  it('is nothing for no cover, or one that is not over the stage', () => {
    expect(leftInset(stage, null, 8)).toBe(0);
    expect(leftInset(stage, { left: 0, top: 44, right: 100, bottom: 560 }, 8)).toBe(0);
    expect(leftInset(stage, { left: 112, top: 1000, right: 364, bottom: 1100 }, 8)).toBe(0);
  });

  it('does not depend on where the cover is in the page, only on its box', () => {
    const outline = { left: 112, top: 44, right: 364, bottom: 560 };
    // The same cover and stage, moved together: the same inset.
    const moved = (r: typeof outline) => ({
      left: r.left + 500,
      top: r.top + 70,
      right: r.right + 500,
      bottom: r.bottom + 70,
    });
    expect(leftInset(moved(stage), moved(outline), 8)).toBe(leftInset(stage, outline, 8));
  });
});
