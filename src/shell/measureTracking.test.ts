// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { TRACKING_SIZES } from './fontTracking.ts';
import { measureTracking } from './measureTracking.ts';

describe('measureTracking', () => {
  it('measures each base size at every size, and leaves nothing behind', () => {
    const before = document.body.childElementCount;
    const table = measureTracking(document, [11, 12]);
    expect(Object.keys(table)).toEqual(['11', '12']);
    expect(table[11].sizes).toBe(TRACKING_SIZES);
    expect(table[11].em).toHaveLength(TRACKING_SIZES.length);
    // Nothing is laid out here: every size measures alike, and nothing needs making up.
    expect(table[11].em.every((e) => e === 0)).toBe(true);
    expect(document.body.childElementCount).toBe(before);
  });
});
