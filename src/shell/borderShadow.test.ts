import { describe, expect, it } from 'vitest';
import { shadowMenu, sidesDiffer, styleForWidth } from './borderShadow.ts';
import { BOOTSTRAP_SHADOWS } from './shadows.ts';

describe('sidesDiffer', () => {
  it('is true for more than one value, not for one colour with spaces in it', () => {
    expect(sidesDiffer('1px')).toBe(false);
    expect(sidesDiffer('rgb(1, 2, 3)')).toBe(false);
    expect(sidesDiffer('0px 0px 1px')).toBe(true);
  });
});

describe('styleForWidth', () => {
  it('gives a width a style to show by where it has none, and takes back its own', () => {
    expect(styleForWidth('none', '2px', false)).toBe('solid');
    expect(styleForWidth('solid none solid solid', '2px', false)).toBe('solid');
    expect(styleForWidth('solid', '2px', false)).toBeNull();
    expect(styleForWidth('dashed', '2px', false)).toBeNull();
    expect(styleForWidth('solid', '0px', true)).toBe('none');
    expect(styleForWidth('solid', '0px', false)).toBeNull();
  });
});

describe('shadowMenu', () => {
  it('names a shadow, says None, and offers the value itself when it is none of them', () => {
    expect(shadowMenu('rgba(0, 0, 0, 0.15) 0px 8px 16px 0px', BOOTSTRAP_SHADOWS)).toMatchObject({
      value: BOOTSTRAP_SHADOWS[1].css,
      custom: false,
    });
    expect(shadowMenu('none', BOOTSTRAP_SHADOWS)).toMatchObject({ value: 'none', custom: false });
    const custom = shadowMenu('red 1px 1px 0px 0px, blue 0px 2px 0px 0px', BOOTSTRAP_SHADOWS);
    expect(custom).toMatchObject({ custom: true, more: 1 });
    expect(custom.options.at(-1)?.label).toBe('Custom');
  });

  it('calls a token by its name and keeps its parts from being edited', () => {
    const menu = shadowMenu('red 1px 1px 0px 0px', undefined, '--shadow-card');
    expect(menu.custom).toBe(false);
    expect(menu.options.at(-1)?.label).toBe('--shadow-card');
  });
});
