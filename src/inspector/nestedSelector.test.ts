import { describe, expect, it } from 'vitest';
import { nestedSelector } from './nestedSelector.ts';

describe('nestedSelector', () => {
  it('puts the parent where the & is, and takes a part with none as a descendant', () => {
    expect(nestedSelector('.card', '&:hover')).toBe(':is(.card):hover');
    expect(nestedSelector('.card', '&.on')).toBe(':is(.card).on');
    expect(nestedSelector('.card', '.title')).toBe(':is(.card) .title');
    expect(nestedSelector('.card', '> .title')).toBe(':is(.card) > .title');
    expect(nestedSelector('.a, .b', '.page &')).toBe('.page :is(.a, .b)');
  });

  it('does each part of a list, and not a comma inside a bracket', () => {
    expect(nestedSelector('.card', '&:hover, .x')).toBe(':is(.card):hover, :is(.card) .x');
    expect(nestedSelector('.card', '&:is(.a, .b)')).toBe(':is(.card):is(.a, .b)');
  });
});
