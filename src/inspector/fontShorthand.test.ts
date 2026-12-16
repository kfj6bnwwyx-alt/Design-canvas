import { describe, expect, it } from 'vitest';
import { fontParts, fontWords } from './fontShorthand.ts';

describe('fontWords', () => {
  it('splits at spaces and slashes outside brackets and quotes', () => {
    expect(fontWords('600 var(--size)/var(--lh) var(--family)')).toEqual([
      '600',
      'var(--size)',
      '/',
      'var(--lh)',
      'var(--family)',
    ]);
    expect(fontWords('12px/1.5 "Helvetica Neue", var(--a, 1px / 2)')).toEqual([
      '12px',
      '/',
      '1.5',
      '"Helvetica Neue",',
      'var(--a, 1px / 2)',
    ]);
  });
  it('gives none for an open bracket or quote', () => {
    expect(fontWords('12px var(--a')).toEqual([]);
  });
});

describe('fontParts', () => {
  it('names each var() part by where it stands', () => {
    expect(fontParts('600 var(--size)/var(--lh) var(--family)')).toEqual({
      size: 'var(--size)',
      lineHeight: 'var(--lh)',
      family: 'var(--family)',
    });
    expect(fontParts('var(--w) 1rem/1.5 serif')).toEqual({ weight: 'var(--w)' });
    expect(fontParts('italic var(--size) var(--family)')).toEqual({ size: 'var(--size)', family: 'var(--family)' });
    expect(fontParts('1rem var(--family)')).toEqual({ family: 'var(--family)' });
  });
  it('is the whole when the value is one var()', () => {
    expect(fontParts('var(--font-body)')).toEqual({ whole: 'var(--font-body)' });
  });
  it('names nothing for literals', () => {
    expect(fontParts('12px/1.5 serif')).toEqual({});
  });
});
