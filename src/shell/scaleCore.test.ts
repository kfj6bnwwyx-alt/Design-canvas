import { describe, expect, it } from 'vitest';
import { fmt, ladderRun, near, px, rawCss, sortedScale, stepOnLadder, stepOnScale, stepRaw } from './scaleCore.ts';
import { PROPS } from './styleProps.ts';

describe('px', () => {
  it('reads plain px lengths, and zero without a unit', () => {
    expect(px('16px')).toBe(16);
    expect(px(' 0 ')).toBe(0);
    expect(px('0px')).toBe(0);
    expect(px('-4px')).toBe(-4);
    expect(px('.5px')).toBe(0.5);
    expect(px('4PX')).toBe(4);
  });

  it('reads the exponent form browsers give very large lengths', () => {
    expect(px('3.35544e+07px')).toBe(33554400);
    expect(px('1e3px')).toBe(1000);
  });

  it('is null for anything that is not a plain px length', () => {
    for (const value of [
      '',
      'auto',
      'normal',
      '1.5',
      '1rem',
      '50%',
      '4 px',
      'calc(1px)',
      'NaNpx',
      'Infinitypx',
      '1px 2px',
    ]) {
      expect(px(value), value).toBeNull();
    }
  });
});

describe('near and fmt', () => {
  it('treats values under a hundredth apart as the same', () => {
    expect(near(1, 1.005)).toBe(true);
    expect(near(1, 1.02)).toBe(false);
  });

  it('writes a number without float noise', () => {
    expect(fmt(0.1 + 0.2)).toBe('0.3');
    expect(fmt(2)).toBe('2');
    expect(fmt(1 / 3)).toBe('0.333');
  });
});

describe('stepOnScale', () => {
  const list = [0, 4, 8, 16];

  it('moves along the list from a value on it', () => {
    expect(stepOnScale(list, 4, 1)).toBe(8);
    expect(stepOnScale(list, 8, -1)).toBe(4);
    expect(stepOnScale(list, 0, 2)).toBe(8);
  });

  it('clamps to the ends instead of leaving the list', () => {
    expect(stepOnScale(list, 8, 10)).toBe(16);
    expect(stepOnScale(list, 8, -10)).toBe(0);
  });

  it('lands the first step from between entries on the neighbour in that direction', () => {
    expect(stepOnScale(list, 6, 1)).toBe(8);
    expect(stepOnScale(list, 6, -1)).toBe(4);
    expect(stepOnScale(list, 6, 2)).toBe(16);
  });

  it('never makes the value smaller when stepping up from past the top, nor larger when stepping down from below the bottom', () => {
    expect(stepOnScale(list, 20, 1)).toBe(20);
    expect(stepOnScale(list, 20, 3)).toBe(20);
    expect(stepOnScale(list, 20, -1)).toBe(16);
    expect(stepOnScale(list, -2, -1)).toBe(-2);
    expect(stepOnScale(list, -2, 1)).toBe(0);
  });

  it('does plain arithmetic when there is no list, and nothing for no steps', () => {
    expect(stepOnScale([], 10, 3)).toBe(13);
    expect(stepOnScale(list, 6, 0)).toBe(6);
  });

  it('works on a list of one', () => {
    expect(stepOnScale([8], 8, 1)).toBe(8);
    expect(stepOnScale([8], 3, 1)).toBe(8);
    expect(stepOnScale([8], 3, -1)).toBe(3);
  });
});

describe('stepOnLadder', () => {
  const ladder = [4, 8, 12];

  it('follows the ladder while the value is under its top', () => {
    expect(stepOnLadder(ladder, 5, 1)).toBe(8);
    expect(stepOnLadder(ladder, 8, 1)).toBe(12);
  });

  it('goes on by the last gap past the top rather than getting stuck', () => {
    expect(stepOnLadder(ladder, 12, 1)).toBe(16);
    expect(stepOnLadder(ladder, 12, 2)).toBe(20);
    expect(stepOnLadder(ladder, 20, 1)).toBe(24);
  });

  it('comes back down from past the top by the same gap, and no lower than the top', () => {
    expect(stepOnLadder(ladder, 20, -1)).toBe(16);
    expect(stepOnLadder(ladder, 14, -1)).toBe(12);
    expect(stepOnLadder(ladder, 14, -5)).toBe(12);
  });

  it('steps down from exactly the top onto the ladder', () => {
    expect(stepOnLadder(ladder, 12, -1)).toBe(8);
  });
});

describe('sortedScale and ladderRun', () => {
  it('sorts ascending with each value once', () => {
    expect(sortedScale([3, 1, 3, 2, 1])).toEqual([1, 2, 3]);
    expect(sortedScale([])).toEqual([]);
    expect(sortedScale([10, 9, -1])).toEqual([-1, 9, 10]);
  });

  it('runs from one value to another, including the end only when it lands on it', () => {
    expect(ladderRun(0, 10, 5)).toEqual([0, 5, 10]);
    expect(ladderRun(0, 9, 5)).toEqual([0, 5]);
    expect(ladderRun(3, 3, 1)).toEqual([3]);
  });

  it('is empty when it ends before it starts', () => {
    expect(ladderRun(5, 0, 1)).toEqual([]);
  });
});

describe('stepRaw', () => {
  it("goes by the property's own increment and stops at zero for anything but a margin", () => {
    const step = PROPS['padding-top'].rawStep;
    expect(stepRaw('padding-top', 10, 2)).toBe(10 + 2 * step);
    expect(stepRaw('padding-top', 0, -3)).toBe(0);
  });

  it('lets a margin go negative', () => {
    const step = PROPS['margin-top'].rawStep;
    expect(stepRaw('margin-top', 0, -3)).toBe(-3 * step);
  });
});

describe('rawCss', () => {
  it('is no scale: values pass through, nothing is flagged, no class is current', () => {
    expect(rawCss.describe('padding-top', '13px', null)).toBe('13px');
    expect(rawCss.current('padding-top', 'pt-4', null)).toBeNull();
    expect(rawCss.onScale('padding-top', '13px')).toBe(true);
  });
});
