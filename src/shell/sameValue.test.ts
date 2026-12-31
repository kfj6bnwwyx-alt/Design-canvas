import { describe, expect, it } from 'vitest';
import { whole } from '../shared/placeLook.ts';
import { type Drawn, sameValue } from './sameValue.ts';

const on = (width: number, height: number, color = 'rgb(0, 0, 0)'): Drawn => ({ width, height, color });
const same = (prop: string, a: string, b: string, x = on(120, 40), y = x) => sameValue(prop, a, b, x, y);

describe('sameValue', () => {
  it('takes a colour for the same however it is written, wherever a value has one', () => {
    const [hex, ok] = ['#155dfc', 'oklch(0.546 0.245 262.881)'];
    expect(same('background-color', 'rgb(21, 93, 252)', ok)).toBe(true);
    expect(same('color', hex, ok)).toBe(true);
    expect(same('box-shadow', `rgb(21, 93, 252) 0px 1px 2px 0px`, `${ok} 0px 1px 2px 0px`)).toBe(true);
    expect(same('border-color', `${hex} rgb(0, 0, 0)`, `${ok} oklch(0 0 0)`)).toBe(true);
    expect(same('filter', `drop-shadow(${hex} 0px 1px 2px)`, `drop-shadow(${ok} 0px 1px 2px)`)).toBe(true);
    expect(
      same('background-image', `linear-gradient(${hex}, rgba(0, 0, 0, 0))`, `linear-gradient(${ok}, transparent)`),
    ).toBe(true);
    expect(same('::before', `"x" ${hex} 10px none`, `"x" ${ok} 10px none`)).toBe(true);
  });

  it('tells colours apart that are not the same, and what is around them', () => {
    expect(same('color', '#155dfc', 'oklch(0.7 0.2 262)')).toBe(false);
    expect(same('color', 'rgba(0, 0, 0, 0.5)', 'rgb(0, 0, 0)')).toBe(false);
    expect(same('box-shadow', '#155dfc 0px 1px 2px 0px', '#155dfc 0px 3px 2px 0px')).toBe(false);
    // An address or a text with what looks like a colour in it is none.
    expect(same('mask-image', 'url("a.svg#fff")', 'url("a.svg#ffffff")')).toBe(false);
    expect(same('::before', '"#fff"', '"#ffffff"')).toBe(false);
  });

  it('tells two of one notation apart however near they are', () => {
    const far = (a: string, b: string) => {
      expect(same('background-color', a, b), `${a} ${b}`).toBe(false);
      expect(same('background-color', b, a), `${b} ${a}`).toBe(false);
    };
    // Tailwind's slate-50 and neutral-50, and white and nearly white.
    far('#f8fafc', '#fafafa');
    far('rgb(248, 250, 252)', 'rgb(250, 250, 250)');
    far('rgb(255, 255, 255)', '#fdfdfd');
    far('rgb(0, 0, 0)', 'rgb(1, 0, 0)');
    far('oklch(0.984 0.003 247.858)', 'oklch(0.985 0.002 247.839)');
    far('color(srgb 0.5 0.5 0.5)', 'color(srgb 0.502 0.5 0.5)');
    far('rgba(0, 0, 0, 0.05)', 'rgba(0, 0, 0, 0.06)');
    far('oklab(0 0 0 / 0.05)', 'rgba(0, 0, 0, 0.06)');
    // What differs only in how one notation can put it is the same.
    expect(same('color', '#fff', 'rgb(255, 255, 255)')).toBe(true);
    expect(same('color', 'rgba(0, 0, 0, 0)', 'transparent')).toBe(true);
    expect(same('color', '#0000000d', 'rgba(0, 0, 0, 0.05)')).toBe(true);
    expect(same('color', 'oklch(50% 0 none)', 'oklch(0.5 0 0deg)')).toBe(true);
  });

  it('allows a rounding between two notations, and no more', () => {
    // Slate-50 as oklch() against slate-50, and gray-50 beside it.
    expect(same('color', 'oklch(0.984 0.003 247.858)', '#f8fafc')).toBe(true);
    expect(same('color', 'oklch(0.984 0.003 247.858)', 'rgb(250, 250, 250)')).toBe(false);
    expect(same('color', 'oklab(0 0 0 / 0.5)', 'rgba(0, 0, 0, 0.5)')).toBe(true);
    expect(same('color', 'color(srgb 1 0 0)', 'rgb(255, 0, 0)')).toBe(true);
    expect(same('color', 'hsl(0deg 100% 50%)', 'rgb(255, 0, 0)')).toBe(true);
  });

  it('says where a colour is alike but for a wide screen, wherever a value has it', () => {
    const [hex, ok] = ['#e7000b', 'oklch(0.577 0.245 27.325)'];
    expect(same('color', hex, ok)).toBe('stronger');
    expect(same('box-shadow', `${hex} 0px 1px 2px 0px`, `${ok} 0px 1px 2px 0px`)).toBe('stronger');
    expect(same('box-shadow', `${hex} 0px 1px 2px 0px`, `${ok} 0px 3px 2px 0px`)).toBe(false);
    expect(same('border-color', `${hex} #fff`, `${ok} #fdfdfd`)).toBe(false);
    const cut = (color: string) => whole(`${color} 0px 1px 2px 0px${', rgb(1, 1, 1) 0px'.repeat(50)}`);
    expect(same('box-shadow', cut(hex), cut(ok))).toBeNull();
  });

  it('tells two apart that both could say how strong they are', () => {
    expect(same('color', 'color(display-p3 1 0 0)', 'color(srgb 1 0 0)')).toBe(false);
    expect(same('color', 'oklch(0.7 0.3 150)', 'oklch(0.7 0.35 150)')).toBe(false);
    expect(same('color', 'color(display-p3 1 1 1)', '#fff')).toBe(true);
    // The same red in two wide notations.
    expect(same('color', 'color(display-p3 1 0 0)', 'color(srgb 1.0931 -0.2267 -0.1501)')).toBe(true);
  });

  it('reads the colour of the words by what they have', () => {
    const [blue, ok] = [on(9, 9, 'rgb(21, 93, 252)'), on(9, 9, 'oklch(0.546 0.245 262.881)')];
    expect(same('outline-color', 'currentcolor', 'rgb(21, 93, 252)', blue)).toBe(true);
    expect(same('outline-color', 'rgb(21, 93, 252)', 'currentcolor', blue, ok)).toBe(true);
    expect(same('outline-color', 'currentcolor', 'rgb(1, 1, 1)', blue)).toBe(false);
  });

  it('takes corners for the same that are as round on both boxes', () => {
    expect(same('border-radius', '9999px', '3.35544e+07px')).toBe(true);
    expect(same('border-radius', '20px', '9999px')).toBe(true);
    expect(same('border-radius', '12px', '9999px')).toBe(false);
    expect(same('border-radius', '50%', '9999px', on(40, 40))).toBe(true);
    expect(same('border-radius', '50%', '9999px')).toBe(false);
    // As high as each other they would be as round, and they aren't.
    expect(same('border-radius', '20px', '9999px', on(120, 40), on(120, 60))).toBe(false);
    expect(same('border-radius', '9999px', '3.35544e+07px', on(120, 40), on(120, 60))).toBe(true);
    expect(same('border-radius', '9999px 9999px 0px 0px', '40px 40px 0px 0px')).toBe(true);
    expect(same('border-radius', '4px 8px', '4px 8px 4px 8px')).toBe(true);
    expect(same('border-radius', '4px / 8px', '4px')).toBe(false);
    // Nothing is known of how round one with no box is.
    expect(same('border-radius', '2px', '9999px', on(0, 0))).toBe(false);
  });

  it('takes nothing for nothing, whatever its unit', () => {
    expect(same('letter-spacing', 'normal', '0px')).toBe(true);
    expect(same('word-spacing', '0px', 'normal')).toBe(true);
    expect(same('gap', 'normal', '0px')).toBe(true);
    expect(same('gap', '0px', '0px 0px')).toBe(true);
    expect(same('background-position', '0% 0%', '0px 0px')).toBe(true);
    expect(same('box-shadow', '#000 0 1px 2px 0', '#000 0px 1px 2px 0px')).toBe(true);
    expect(same('letter-spacing', 'normal', '1px')).toBe(false);
  });

  it('takes a font for the same with quotes and without, but no family that is named like a kind', () => {
    expect(same('font-family', '"Open Sans", serif', 'Open Sans, serif')).toBe(true);
    expect(same('font-family', "'Inter',sans-serif", 'inter, sans-serif')).toBe(true);
    expect(same('font-family', '"serif"', 'serif')).toBe(false);
    expect(same('font-family', 'Inter, serif', 'serif, Inter')).toBe(false);
    expect(same('font-weight', 'normal', '400')).toBe(true);
    expect(same('font-weight', 'bold', '700')).toBe(true);
    expect(same('font-weight', '400', '700')).toBe(false);
  });

  it('takes what moves nothing for no transform', () => {
    expect(same('transform', 'none', 'matrix(1, 0, 0, 1, 0, 0)')).toBe(true);
    expect(same('transform', 'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)', 'none')).toBe(true);
    expect(same('transform', 'none', 'matrix(1, 0, 0, 1, 4, 0)')).toBe(false);
    expect(same('scale', 'none', '1')).toBe(true);
    expect(same('rotate', 'none', '0deg')).toBe(true);
  });

  it('takes the ways to write one gradient or one way of repeating for the same', () => {
    const g = (s: string) => `linear-gradient(${s})`;
    expect(same('background-image', g('to right, #fff, #000'), g('90deg, #fff 0%, #000 100%'))).toBe(true);
    expect(same('background-image', g('180deg, #fff, #000'), g('#fff, #000'))).toBe(true);
    expect(same('background-image', g('to right, #fff, #000'), g('to left, #fff, #000'))).toBe(false);
    expect(same('background-image', g('#fff 10%, #000'), g('#fff, #000'))).toBe(false);
    expect(same('background-size', 'auto', 'auto auto')).toBe(true);
    expect(same('background-repeat', 'no-repeat', 'no-repeat no-repeat')).toBe(true);
  });

  it('allows a hair of a length, and none of a bare number', () => {
    expect(same('padding-top', '12px', '12.01px')).toBe(true);
    expect(same('padding-top', '12px', '13px')).toBe(false);
    expect(same('padding-top', '12px', '12%')).toBe(false);
    expect(same('opacity', '0.5', '0.55')).toBe(false);
    expect(same('z-index', 'auto', '0')).toBe(false);
  });

  it('can’t tell of what was cut short and is written another way as far as it goes', () => {
    const cut = (color: string, end: string) =>
      whole(`${color} 0px 1px 2px 0px${', rgb(1, 1, 1) 0px'.repeat(50)}${end}`);
    expect(same('box-shadow', cut('#155dfc', ''), cut('oklch(0.546 0.245 262.881)', ''))).toBeNull();
    expect(same('box-shadow', cut('#155dfc', ''), cut('#ff0000', ''))).toBe(false);
    expect(same('box-shadow', cut('#155dfc', 'a'), cut('#155dfc', 'b'))).toBe(false);
  });
});
