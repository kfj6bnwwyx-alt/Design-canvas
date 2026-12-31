import { describe, expect, it } from 'vitest';
import { CHROMA_MAX, track } from './colorTracks.ts';

const clay = { l: 0.72, c: 0.11, h: 75, a: 1 };
const stops = (background: string) => background.match(/oklch\([^)]*\)/g) ?? [];

describe('a slider’s track', () => {
  it('shows a dozen of the colours it would give, the rest of the colour kept', () => {
    const lightness = stops(track('l', clay).background);
    expect(lightness).toHaveLength(12);
    expect(lightness[0]).toBe('oklch(0 0.11 75)');
    expect(lightness[11]).toBe('oklch(1 0.11 75)');
    expect(stops(track('c', clay).background)[11]).toBe(`oklch(0.72 ${CHROMA_MAX} 75)`);
    expect(stops(track('h', clay).background)[11]).toBe('oklch(0.72 0.11 360)');
    expect(stops(track('a', clay).background)).toEqual(['oklch(0.72 0.11 75 / 0)', 'oklch(0.72 0.11 75)']);
  });

  it('says where a standard screen stops, on the chroma it stops at', () => {
    expect(track('c', clay).srgbUntil).toBeCloseTo(0.152, 2);
    expect(track('l', clay).srgbUntil).toBeUndefined();
  });
});
