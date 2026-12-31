import { describe, expect, it } from 'vitest';
import { isId } from '../shared/ids.ts';
import {
  clampDocWidth,
  clampFrameHeight,
  DOC_WIDTH,
  type FrameModel,
  MAX_FRAME_HEIGHT,
  MIN_FRAME_HEIGHT,
  newId,
  nextVariantName,
} from './board.ts';

const variant = (id: string, of: string, name: string): FrameModel => ({
  id,
  path: '/',
  device: 'Desktop',
  x: 0,
  y: 0,
  variant: { name, of },
});

describe('clampFrameHeight', () => {
  it('keeps a height in range as whole pixels', () => {
    expect(clampFrameHeight(900)).toBe(900);
    expect(clampFrameHeight(900.4)).toBe(900);
    expect(clampFrameHeight(900.6)).toBe(901);
  });

  it('holds to the limits, and a value on one stays', () => {
    expect(clampFrameHeight(0)).toBe(MIN_FRAME_HEIGHT);
    expect(clampFrameHeight(-50)).toBe(MIN_FRAME_HEIGHT);
    expect(clampFrameHeight(MIN_FRAME_HEIGHT)).toBe(MIN_FRAME_HEIGHT);
    expect(clampFrameHeight(MAX_FRAME_HEIGHT)).toBe(MAX_FRAME_HEIGHT);
    expect(clampFrameHeight(MAX_FRAME_HEIGHT + 1)).toBe(MAX_FRAME_HEIGHT);
    expect(clampFrameHeight(Number.POSITIVE_INFINITY)).toBe(MAX_FRAME_HEIGHT);
    expect(clampFrameHeight(Number.NEGATIVE_INFINITY)).toBe(MIN_FRAME_HEIGHT);
  });
});

describe('clampDocWidth', () => {
  it('holds to the card width limits and rounds to whole pixels', () => {
    expect(clampDocWidth(360)).toBe(360);
    expect(clampDocWidth(360.5)).toBe(361);
    expect(clampDocWidth(1)).toBe(DOC_WIDTH.min);
    expect(clampDocWidth(-1)).toBe(DOC_WIDTH.min);
    expect(clampDocWidth(DOC_WIDTH.max + 1)).toBe(DOC_WIDTH.max);
    expect(clampDocWidth(Number.POSITIVE_INFINITY)).toBe(DOC_WIDTH.max);
  });
});

describe('nextVariantName', () => {
  it('starts at A and takes the next letter free', () => {
    expect(nextVariantName([], 'src')).toBe('Variant A');
    expect(nextVariantName([variant('v1', 'src', 'Variant A')], 'src')).toBe('Variant B');
  });

  it('fills a gap rather than going past it', () => {
    const frames = [variant('v1', 'src', 'Variant A'), variant('v2', 'src', 'Variant C')];
    expect(nextVariantName(frames, 'src')).toBe('Variant B');
  });

  it("counts only the source's own variants", () => {
    const frames = [variant('v1', 'other', 'Variant A'), variant('v2', 'other', 'Variant B')];
    expect(nextVariantName(frames, 'src')).toBe('Variant A');
  });

  it('is not held up by a variant someone renamed', () => {
    expect(nextVariantName([variant('v1', 'src', 'Roomy')], 'src')).toBe('Variant A');
  });

  it('goes on with numbers after Z', () => {
    const letters = Array.from({ length: 26 }, (_, i) =>
      variant(`v${i}`, 'src', `Variant ${String.fromCharCode(65 + i)}`),
    );
    expect(nextVariantName(letters, 'src')).toBe('Variant 27');
  });

  it('ignores an ordinary screen with the same id as a source', () => {
    const plain: FrameModel = { id: 'src', path: '/', device: 'Desktop', x: 0, y: 0 };
    expect(nextVariantName([plain], 'src')).toBe('Variant A');
  });
});

describe('newId', () => {
  it('reads as an id the board will take back, with the prefix it was asked for', () => {
    for (let i = 0; i < 50; i++) {
      const id = newId('f');
      expect(isId(id)).toBe(true);
      expect(id.startsWith('f_')).toBe(true);
    }
  });
});
