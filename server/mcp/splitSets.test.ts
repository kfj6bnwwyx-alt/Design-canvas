import { describe, expect, it } from 'vitest';
import type { NamedThing } from '../../src/shared/names.ts';
import { setsSplitBySize, splitSetsNote } from './splitSets.ts';

const screen = (device: string, set?: number): NamedThing => ({
  name: `/a · ${device}`,
  kind: 'screen',
  page: '/a',
  device,
  ...(set !== undefined && { set }),
});

describe('splitSetsNote', () => {
  const names = [screen('Laptop', 1), screen('Tablet', 1), screen('Laptop', 2), screen('Mobile', 2), screen('Laptop')];
  it('counts the sets that have more than one size', () => {
    expect(setsSplitBySize(names)).toBe(2);
    expect(setsSplitBySize([screen('Laptop', 1), screen('Laptop', 1), screen('Laptop')])).toBe(0);
  });
  it('says so when rows by size split sets', () => {
    expect(splitSetsNote(names, 'device')).toMatch(/^2 sets of sizes were split across rows/);
    expect(splitSetsNote([screen('Laptop', 1), screen('Tablet', 1)], 'device')).toMatch(/^1 set of sizes was split/);
  });
  it('says nothing by page, or with no sets', () => {
    expect(splitSetsNote(names, 'page')).toBeNull();
    expect(splitSetsNote([screen('Laptop'), screen('Tablet')], 'device')).toBeNull();
  });
});
