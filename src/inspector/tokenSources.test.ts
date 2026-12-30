import { describe, expect, it } from 'vitest';
import { partsFor, splitParts } from './tokenSources.ts';

describe('splitParts', () => {
  it('splits at the spaces outside any bracket', () => {
    expect(splitParts('var(--a) 1px  calc(1px + var(--b, 2px))')).toEqual([
      'var(--a)',
      '1px',
      'calc(1px + var(--b, 2px))',
    ]);
    expect(splitParts('1px solid var(--c)')).toEqual(['1px', 'solid', 'var(--c)']);
  });

  it('gives nothing for a slash between values or a bracket left open', () => {
    expect(splitParts('1px / 2px')).toEqual([]);
    expect(splitParts('var(--a 1px')).toEqual([]);
  });
});

describe('partsFor', () => {
  const sides = (prop: 'padding' | 'margin', value: string) =>
    (['top', 'right', 'bottom', 'left'] as const).map((s) => partsFor(`${prop}-${s}`, prop, value));

  it('gives a box shorthand’s part to each side, for one to four values', () => {
    expect(sides('padding', 'var(--a)')).toEqual([['var(--a)'], ['var(--a)'], ['var(--a)'], ['var(--a)']]);
    expect(sides('padding', 'var(--a) var(--b)')).toEqual([['var(--a)'], ['var(--b)'], ['var(--a)'], ['var(--b)']]);
    expect(sides('margin', 'var(--a) var(--b) var(--c)')).toEqual([
      ['var(--a)'],
      ['var(--b)'],
      ['var(--c)'],
      ['var(--b)'],
    ]);
    expect(sides('margin', '1px var(--b) 3px var(--d)')).toEqual([['1px'], ['var(--b)'], ['3px'], ['var(--d)']]);
  });

  it('names nothing for a box shorthand with five values', () => {
    expect(sides('padding', '1px 2px 3px 4px 5px')).toEqual([[], [], [], []]);
  });

  it('gives the logical shorthands’ first part to top and left, the last to bottom and right', () => {
    expect(partsFor('padding-top', 'padding-block', 'var(--a) var(--b)')).toEqual(['var(--a)']);
    expect(partsFor('padding-bottom', 'padding-block', 'var(--a) var(--b)')).toEqual(['var(--b)']);
    expect(partsFor('padding-bottom', 'padding-block', 'var(--a)')).toEqual(['var(--a)']);
    expect(partsFor('margin-left', 'margin-inline', 'var(--a) var(--b)')).toEqual(['var(--a)']);
    expect(partsFor('margin-right', 'margin-inline', 'var(--a) var(--b)')).toEqual(['var(--b)']);
  });

  it('takes a gap or radius of several values only when they are all one', () => {
    expect(partsFor('gap', 'gap', 'var(--g) var(--g)')).toEqual(['var(--g)']);
    expect(partsFor('gap', 'gap', 'var(--a) var(--b)')).toEqual([]);
    expect(partsFor('border-radius', 'border-radius', 'var(--r) var(--r) var(--r) var(--r)')).toEqual(['var(--r)']);
    expect(partsFor('border-radius', 'border-radius', 'var(--r) 0')).toEqual([]);
  });

  it('offers each part of a `background` for the colour, and names nothing for other props with several values', () => {
    expect(partsFor('background-color', 'background', 'var(--surface) url(x.png) no-repeat')).toEqual([
      'var(--surface)',
      'url(x.png)',
      'no-repeat',
    ]);
    expect(partsFor('color', 'color', 'var(--a) var(--b)')).toEqual([]);
    expect(partsFor('background-color', 'background-color', 'var(--a) var(--b)')).toEqual([]);
  });

  it('is the whole value for one part, which may hold a fallback, and nothing for an empty one', () => {
    expect(partsFor('color', 'color', ' var(--a, 1px 2px) ')).toEqual(['var(--a, 1px 2px)']);
    expect(partsFor('color', 'color', '')).toEqual([]);
  });
});

describe('partsFor a font shorthand', () => {
  const font = '600 var(--size)/var(--lh) var(--family)';
  it('gives each longhand the part that stands in its place', () => {
    expect(partsFor('font-size', 'font', font)).toEqual(['var(--size)']);
    expect(partsFor('line-height', 'font', font)).toEqual(['var(--lh)']);
    expect(partsFor('font-weight', 'font', font)).toEqual([]);
    expect(partsFor('font-weight', 'font', 'var(--w) 1rem serif')).toEqual(['var(--w)']);
  });
  it('gives no longhand a token that is the whole font', () => {
    for (const prop of ['font-size', 'line-height', 'font-weight'] as const)
      expect(partsFor(prop, 'font', 'var(--font-body)')).toEqual([]);
  });
});

it('gives a corner its own part of a radius, and nothing for an oval one', () => {
  expect(partsFor('border-top-right-radius', 'border-radius', 'var(--a) var(--b)')).toEqual(['var(--b)']);
  expect(partsFor('border-bottom-left-radius', 'border-radius', 'var(--a) 0 var(--c)')).toEqual(['0']);
  expect(partsFor('border-top-left-radius', 'border-radius', 'var(--a) / var(--b)')).not.toContain('var(--a)');
  expect(partsFor('border-top-left-radius', 'border-top-left-radius', 'var(--a) var(--b)')).toEqual([]);
});
