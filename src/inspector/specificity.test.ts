// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { compareWeight, matchedWeight, specificity } from './specificity.ts';

describe('specificity', () => {
  it('counts ids, classes with attributes and pseudo-classes, and types with pseudo-elements', () => {
    expect(specificity('#a')).toEqual([1, 0, 0]);
    expect(specificity('.a')).toEqual([0, 1, 0]);
    expect(specificity('div')).toEqual([0, 0, 1]);
    expect(specificity('div.x[data-a]:hover::before')).toEqual([0, 3, 2]);
    expect(specificity('ul > li.x + a#y')).toEqual([1, 1, 3]);
    expect(specificity('*')).toEqual([0, 0, 0]);
  });

  it('takes :is, :not and :has as their most specific argument, and :where as nothing', () => {
    expect(specificity(':is(.a, #b) p')).toEqual([1, 0, 1]);
    expect(specificity(':not(.a)')).toEqual([0, 1, 0]);
    expect(specificity('a:has(> img.x)')).toEqual([0, 1, 2]);
    expect(specificity(':where(#a, .b) p')).toEqual([0, 0, 1]);
  });

  it('is not taken in by a comma, a bracket or a quote inside an argument or an attribute', () => {
    expect(specificity('a[title="x, y .z"]')).toEqual([0, 1, 1]);
    expect(specificity(':is(.a, .b > c) d')).toEqual([0, 1, 2]);
  });

  it('compares id, class, type in that order', () => {
    expect(compareWeight([1, 0, 0], [0, 9, 9])).toBeGreaterThan(0);
    expect(compareWeight([0, 1, 0], [0, 0, 5])).toBeGreaterThan(0);
    expect(compareWeight([0, 1, 1], [0, 1, 1])).toBe(0);
  });
});

describe('matchedWeight', () => {
  it('is the most specific part of a selector list the element matches', () => {
    document.body.innerHTML = '<div id="a" class="b"></div>';
    const el = document.getElementById('a') as Element;
    expect(matchedWeight(el, '.b, #a, .nope.nope')).toEqual([1, 0, 0]);
    expect(matchedWeight(el, '.nope, div.b')).toEqual([0, 1, 1]);
  });
});
