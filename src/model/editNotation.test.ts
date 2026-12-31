import { describe, expect, it } from 'vitest';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { sameCssValue } from './tokenValues.ts';

const verified = () => true;

/** Record `prop` going from `from` to `to`, on top of `edits`. */
const record = (edits: TrackedEdit[], prop: string, from: string, to: string, isVerified = false) =>
  recordChange(edits, el('a'), prop, same(from, to), same(from, to), ctx(isVerified ? verified : undefined));

describe('sameCssValue', () => {
  it('is one value written two ways in notation, and no more', () => {
    expect(sameCssValue('16px', '16.0px')).toBe(true);
    expect(sameCssValue('#fff', 'rgb(255, 255, 255)')).toBe(true);
    expect(sameCssValue('0', '0px')).toBe(true);
    expect(sameCssValue('16px', '16.3px')).toBe(false);
    expect(sameCssValue('#fff', '#fefefe')).toBe(false);
  });

  it('leaves rem, em and percent alone: the shell does not know the root or the parent', () => {
    expect(sameCssValue('1rem', '16px')).toBe(false);
    expect(sameCssValue('1em', '16px')).toBe(false);
    expect(sameCssValue('1.0rem', '1rem')).toBe(true);
  });
});

describe('a change back to what the edit started from, written another way', () => {
  it('is no change for a colour', () => {
    const first = record([], 'color', '#ff0000', '#00ff00');
    expect(record(first, 'color', '#ff0000', 'rgb(255, 0, 0)')).toEqual([]);
  });

  it('is no change for a length', () => {
    const first = record([], 'margin-top', '16px', '24px');
    expect(record(first, 'margin-top', '16px', '16.0px')).toEqual([]);
  });

  it('is no change from a verified edit when going back to what source holds', () => {
    const first = record([], 'color', '#ffffff', '#000000');
    expect(record(first, 'color', '#ffffff', 'rgb(0, 0, 0)', true)).toEqual([]);
  });

  it('stays an edit for rem against px', () => {
    const first = record([], 'margin-top', '8px', '1rem');
    expect(record(first, 'margin-top', '8px', '16px', true)).toHaveLength(1);
  });

  it('stays an edit for a small real difference', () => {
    const first = record([], 'margin-top', '16px', '24px');
    expect(record(first, 'margin-top', '16px', '16.3px')).toHaveLength(1);
  });
});
