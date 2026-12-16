import { describe, expect, it } from 'vitest';
import { drawSize, FIRST_TRY, MOST_TRIES, nextTry } from './imageShrink.ts';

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
