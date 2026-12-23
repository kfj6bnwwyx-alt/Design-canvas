import { describe, expect, it, vi } from 'vitest';
import {
  afterDense,
  denseSize,
  drawDensity,
  drawForZoom,
  drawSize,
  FIRST_TRY,
  MOST_TRIES,
  nextTry,
  pictureDensity,
} from './imageShrink.ts';

describe('drawSize', () => {
  it("draws at the size shown, keeping the picture's shape", () => {
    expect(drawSize({ width: 2000, height: 1000 }, { width: 400, height: 200 })).toEqual({ width: 400, height: 200 });
  });

  it('covers the box when it is shown in another shape, as object-fit would', () => {
    expect(drawSize({ width: 2000, height: 1000 }, { width: 200, height: 200 })).toEqual({ width: 400, height: 200 });
  });

  it('never goes above its own size', () => {
    expect(drawSize({ width: 100, height: 50 }, { width: 800, height: 400 })).toEqual({ width: 100, height: 50 });
  });

  it('gives nothing for a picture not shown or not loaded', () => {
    expect(drawSize({ width: 100, height: 50 }, { width: 0, height: 0 })).toBeNull();
    expect(drawSize({ width: 0, height: 0 }, { width: 10, height: 10 })).toBeNull();
  });
});

describe('a screen of more than one pixel to the point', () => {
  const natural = { width: 2000, height: 1000 };
  const shown = { width: 400, height: 200 };

  it('is drawn for at its density, never above the picture’s own size', () => {
    expect(denseSize(natural, shown, 2)).toEqual({ size: { width: 800, height: 400 }, plain: 0.5 });
    expect(denseSize(natural, shown, 1)).toEqual({ size: shown, plain: 1 });
    expect(denseSize({ width: 600, height: 300 }, shown, 2)).toEqual({
      size: { width: 600, height: 300 },
      plain: 2 / 3,
    });
    expect(denseSize({ width: 100, height: 50 }, shown, 2)).toEqual({ size: { width: 100, height: 50 }, plain: 1 });
    expect(denseSize(natural, { width: 0, height: 0 }, 2)).toBeNull();
  });

  it('counts between one and three pixels, whatever the browser says', () => {
    expect([0.5, 1, 1.5, 2, 5, Number.NaN].map(drawDensity)).toEqual([1, 1, 1.5, 2, 3, 1]);
  });

  it('is cut to the room it has, and is never worse than on a plain screen', () => {
    const size = { width: 800, height: 400 };
    // A little over: still sharper than the size shown.
    expect(afterDense(120_000, 100_000, 0.5, size)?.scale).toBeCloseTo(0.84, 2);
    // Far over: the size shown, at the quality a plain screen starts from.
    expect(afterDense(1_000_000, 100_000, 0.5, size)).toEqual({ scale: 0.5, quality: FIRST_TRY.quality });
    expect(afterDense(9_000_000, 100, 0.5, size)).toEqual({ scale: 0.5, quality: FIRST_TRY.quality });
  });
});

describe('nextTry', () => {
  const size = { width: 800, height: 600 };

  it('goes smaller by what the data was over the room, with a little to spare', () => {
    const next = nextTry(1, FIRST_TRY, 400_000, 100_000, size);
    expect(next?.scale).toBeCloseTo(0.46, 2);
    expect(next?.quality).toBeLessThan(FIRST_TRY.quality);
  });

  it('never goes larger than it was', () => {
    expect(nextTry(1, { scale: 0.5, quality: 0.8 }, 10, 1_000_000, size)?.scale).toBe(0.5);
  });

  it('gives up after enough tries, or when a side would be too small', () => {
    expect(nextTry(MOST_TRIES, FIRST_TRY, 400_000, 100_000, size)).toBeNull();
    expect(nextTry(1, FIRST_TRY, 4_000_000, 100, size)).toBeNull();
  });
});

describe('drawForZoom', () => {
  it('raises the density pictures are drawn at, never past the most, and never lowers it', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    expect(pictureDensity()).toBe(1);
    expect(drawForZoom(2)).toBe(true);
    expect(pictureDensity()).toBe(2);
    expect(drawForZoom(1)).toBe(false);
    expect(drawForZoom(Number.NaN)).toBe(false);
    expect(drawForZoom(8)).toBe(true);
    expect(pictureDensity()).toBe(3);
    vi.unstubAllGlobals();
  });
});
