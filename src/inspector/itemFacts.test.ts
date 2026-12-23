import { describe, expect, it } from 'vitest';
import { areaAt, explicitTracks, fromStart, spanOf, trackSizes } from './itemFacts.ts';

// What is arithmetic here; what is read from a layout is compared with Chrome in e2e/importantPercent.spec.ts.

describe('trackSizes', () => {
  it('reads the tracks as laid out, line names aside, and nothing when one is no length', () => {
    expect(trackSizes('200px 344.219px')).toEqual([200, 344.219]);
    expect(trackSizes('[side] 200px [main start] 10px')).toEqual([200, 10]);
    for (const text of ['none', '', 'subgrid [a]', '200px 1fr']) expect(trackSizes(text), text).toBeNull();
  });
});

describe('spanOf', () => {
  it('counts the tracks between two lines, a span, or one', () => {
    expect(spanOf('auto', 'auto')).toBe(1);
    expect(spanOf('2', 'auto')).toBe(1);
    expect(spanOf('2', '4')).toBe(2);
    expect(spanOf('4', '2')).toBe(2);
    expect(spanOf('span 3', 'auto')).toBe(3);
    expect(spanOf('2', 'span 2')).toBe(2);
  });

  it('is nothing for a line counted from the end, or a named one', () => {
    expect(spanOf('1', '-1')).toBeNull();
    expect(spanOf('side', 'auto')).toBeNull();
  });
});

describe('areaAt', () => {
  it('finds the area by where it starts', () => {
    expect(areaAt([200, 390], 10, 1, 210)).toBe(390);
    expect(areaAt([100, 200, 280], 10, 2, 110.02)).toBe(490);
  });

  it('is nothing between two lines, where two tracks start at once, or past the last', () => {
    expect(areaAt([200, 390], 10, 1, 150)).toBeNull();
    expect(areaAt([100, 0, 50], 0, 1, 100)).toBeNull();
    expect(areaAt([200, 390], 10, 2, 210)).toBeNull();
  });
});

describe('explicitTracks', () => {
  it('counts what a template declares, repeats and functions included, line names aside', () => {
    expect(explicitTracks('200px 1fr')).toBe(2);
    expect(explicitTracks('repeat(3, minmax(0px, 1fr))')).toBe(3);
    expect(explicitTracks('[a] 100px [b c] repeat(2, [d] 1fr 2fr)')).toBe(5);
  });

  it('is nothing where the count depends on the room or there is none', () => {
    for (const text of ['repeat(auto-fill, 100px)', 'repeat(auto-fit, 1fr)', 'none', 'subgrid'])
      expect(explicitTracks(text), text).toBeNull();
  });
});

describe('fromStart', () => {
  it('turns a line counted from the end into the line from the start', () => {
    expect(fromStart('-1', 12)).toBe('13');
    expect(fromStart('-2', 4)).toBe('4');
    expect(fromStart('2', 4)).toBe('2');
    expect(fromStart('-1', null)).toBe('-1');
    expect(fromStart('-9', 2)).toBe('-9');
  });
});
