import { describe, expect, it } from 'vitest';
import { canvasGone, GONE_AFTER, nextMisses } from './canvasReach.ts';

describe('canvasReach', () => {
  it('counts polls in a row with no answer, and starts over with an answer', () => {
    expect(nextMisses(0, false)).toBe(1);
    expect(nextMisses(1, false)).toBe(2);
    expect(nextMisses(5, true)).toBe(0);
  });

  it('calls the canvas gone only after more than a blip', () => {
    expect(canvasGone(0)).toBe(false);
    expect(canvasGone(GONE_AFTER - 1)).toBe(false);
    expect(canvasGone(GONE_AFTER)).toBe(true);
  });
});
