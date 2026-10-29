import { describe, expect, it } from 'vitest';
import { UNKNOWN_PROJECT } from '../shared/project.ts';
import type { Scope } from './edits.ts';
import { bootstrapScale, px, rawCss, scaleFor, stepOnScale, tailwindScale } from './scale.ts';
import { DEVICES } from './viewport.ts';

const scope = (name: string): Scope => {
  const d = DEVICES.find((x) => x.name === name);
  if (!d) throw new Error(name);
  return { breakpoint: d.name, media: d.media };
};

describe('stepOnScale', () => {
  const list = [0, 4, 8, 16, 24];
  it('moves along the list from a value on it', () => {
    expect(stepOnScale(list, 8, 1)).toBe(16);
    expect(stepOnScale(list, 8, -2)).toBe(0);
  });
  it('lands on the neighbour first from a value between entries', () => {
    expect(stepOnScale(list, 10, 1)).toBe(16);
    expect(stepOnScale(list, 10, -1)).toBe(8);
    expect(stepOnScale(list, 10, 2)).toBe(24);
  });
  it('clamps at the ends', () => {
    expect(stepOnScale(list, 24, 10)).toBe(24);
    expect(stepOnScale(list, 0, -1)).toBe(0);
    expect(stepOnScale(list, 30, -1)).toBe(24);
    expect(stepOnScale(list, -5, 1)).toBe(0);
  });
  it('never moves the wrong way from beyond the ends', () => {
    expect(stepOnScale(list, 30, 1)).toBe(30);
    expect(stepOnScale(list, -5, -1)).toBe(-5);
  });
});

describe('px', () => {
  it('reads plain px lengths only', () => {
    expect(px('16px')).toBe(16);
    expect(px('-4.5px')).toBe(-4.5);
    expect(px('normal')).toBeNull();
    expect(px('1.5')).toBeNull();
  });
});

describe('scaleFor', () => {
  it('picks the scale for the detected CSS framework', () => {
    expect(scaleFor(UNKNOWN_PROJECT)).toBe(rawCss);
    expect(scaleFor({ ...UNKNOWN_PROJECT, css: 'bootstrap' })).toBe(bootstrapScale);
    expect(scaleFor({ ...UNKNOWN_PROJECT, css: 'tailwind', tailwind: { version: 4 } }).css).toBe('tailwind');
  });
});

describe('tailwindScale v4', () => {
  const tw = tailwindScale({ version: 4 });

  it('describes spacing as classes on the scale, arbitrary values off it', () => {
    expect(tw.describe('padding-top', '16px', null)).toBe('pt-4');
    expect(tw.describe('padding-left', '10px', null)).toBe('pl-2.5');
    expect(tw.describe('padding-left', '5px', null)).toBe('pl-1.25');
    expect(tw.describe('gap', '0px', null)).toBe('gap-0');
    expect(tw.describe('margin-top', '-8px', null)).toBe('-mt-2');
    // v4 takes any multiple of 0.25 steps, so 13px is `pt-3.25`; 13.5px is off the scale.
    expect(tw.describe('padding-top', '13px', null)).toBe('pt-3.25');
    expect(tw.describe('padding-top', '13.5px', null)).toBe('pt-[13.5px]');
    expect(tw.onScale('padding-top', '13.5px')).toBe(false);
    expect(tw.onScale('padding-top', '16px')).toBe(true);
  });

  it('describes type: sizes by name, leading in spacing steps, weights by name', () => {
    expect(tw.describe('font-size', '14px', null)).toBe('text-sm');
    expect(tw.describe('font-size', '15px', null)).toBe('text-[15px]');
    expect(tw.describe('line-height', '24px', null)).toBe('leading-6');
    expect(tw.describe('line-height', '23px', null)).toBe('leading-[23px]');
    expect(tw.describe('line-height', 'normal', null)).toBe('leading-[normal]');
    expect(tw.describe('font-weight', '600', null)).toBe('font-semibold');
    expect(tw.describe('font-weight', '650', null)).toBe('font-[650]');
  });

  it('uses the project theme: spacing unit, named sizes and breakpoints', () => {
    const custom = tailwindScale({ version: 4, spacing: 5, text: { hero: 64, sm: 13 }, breakpoints: { md: 800 } });
    expect(custom.describe('padding-top', '20px', null)).toBe('pt-4');
    expect(custom.describe('font-size', '64px', null)).toBe('text-hero');
    expect(custom.describe('font-size', '13px', null)).toBe('text-sm');
    expect(custom.step('font-size', 13, 1)).toBe(16);
    // Tablet starts at 768, which is no longer `md` in this theme.
    expect(custom.describe('padding-top', '20px', scope('Tablet'))).toBe('min-[768px]:max-xl:pt-4');
  });

  it('prefixes breakpoint-scoped changes with the device range', () => {
    expect(tw.describe('padding-top', '16px', scope('Mobile'))).toBe('max-md:pt-4');
    expect(tw.describe('padding-top', '16px', scope('Tablet'))).toBe('md:max-xl:pt-4');
    expect(tw.describe('padding-top', '16px', scope('Laptop'))).toBe('xl:max-[1440px]:pt-4');
    expect(tw.describe('padding-top', '16px', scope('Desktop'))).toBe('min-[1440px]:pt-4');
  });

  it('finds the class that sets a prop today, narrowest first', () => {
    const classes = 'card p-6 py-4 pt-2 text-red-500 text-lg font-sans font-bold md:pt-8 hover:p-1';
    expect(tw.current('padding-top', classes, null)).toBe('pt-2');
    expect(tw.current('padding-bottom', classes, null)).toBe('py-4');
    expect(tw.current('padding-left', classes, null)).toBe('p-6');
    expect(tw.current('font-size', classes, null)).toBe('text-lg');
    expect(tw.current('font-weight', classes, null)).toBe('font-bold');
    expect(tw.current('gap', classes, null)).toBeNull();
    expect(tw.current('padding-top', 'md:max-xl:pt-3 pt-1', scope('Tablet'))).toBe('md:max-xl:pt-3');
    expect(tw.current('padding-top', 'pt-1', scope('Tablet'))).toBeNull();
  });

  it('reads negative, important and arbitrary classes', () => {
    expect(tw.current('margin-top', '-mt-4', null)).toBe('-mt-4');
    expect(tw.current('padding-top', '!pt-3', null)).toBe('pt-3');
    expect(tw.current('padding-top', 'pt-[13px]', null)).toBe('pt-[13px]');
    expect(tw.current('font-size', 'text-[15px]', null)).toBe('text-[15px]');
    expect(tw.current('padding-top', '[&:hover]:pt-2', null)).toBeNull();
  });

  it('steps through the spacing, size and leading scales', () => {
    expect(tw.step('padding-top', 12, 1)).toBe(14);
    expect(tw.step('padding-top', 13, 1)).toBe(14);
    expect(tw.step('padding-top', 0, -1)).toBe(0);
    expect(tw.step('margin-top', 0, -1)).toBe(-2);
    expect(tw.step('font-size', 14, 1)).toBe(16);
    expect(tw.step('font-size', 15, -1)).toBe(14);
    expect(tw.step('line-height', 24, 1)).toBe(28);
  });
});

describe('tailwindScale v3', () => {
  const tw = tailwindScale({ version: 3 });

  it('keeps to the fixed scale: 1px is `px`, odd steps are arbitrary', () => {
    expect(tw.describe('padding-top', '1px', null)).toBe('pt-px');
    expect(tw.describe('padding-top', '52px', null)).toBe('pt-[52px]');
    expect(tw.describe('padding-top', '56px', null)).toBe('pt-14');
    expect(tw.describe('padding-top', '5px', null)).toBe('pt-[5px]');
    expect(tw.describe('line-height', '44px', null)).toBe('leading-[44px]');
    expect(tw.describe('line-height', '40px', null)).toBe('leading-10');
  });
  it('steps through 1px', () => {
    expect(tw.step('padding-top', 0, 1)).toBe(1);
    expect(tw.step('padding-top', 1, 1)).toBe(2);
  });
});

describe('bootstrapScale', () => {
  it('describes spacing 0–5, fs-1…6 and fw-* as classes', () => {
    expect(bootstrapScale.describe('padding-top', '16px', null)).toBe('pt-3');
    expect(bootstrapScale.describe('padding-right', '48px', null)).toBe('pe-5');
    expect(bootstrapScale.describe('margin-left', '4px', null)).toBe('ms-1');
    expect(bootstrapScale.describe('gap', '24px', null)).toBe('gap-4');
    expect(bootstrapScale.describe('font-size', '28px', null)).toBe('fs-3');
    expect(bootstrapScale.describe('font-weight', '700', null)).toBe('fw-bold');
  });
  it('keeps raw CSS off the scale, for line height, and for one device range', () => {
    expect(bootstrapScale.describe('padding-top', '12px', null)).toBe('12px');
    expect(bootstrapScale.onScale('padding-top', '12px')).toBe(false);
    expect(bootstrapScale.describe('line-height', '24px', null)).toBe('24px');
    expect(bootstrapScale.onScale('line-height', '23px')).toBe(true);
    expect(bootstrapScale.describe('padding-top', '16px', scope('Tablet'))).toBe('16px');
  });
  it('finds the current class and steps through the spacers', () => {
    expect(bootstrapScale.current('padding-top', 'card py-2 p-4', null)).toBe('py-2');
    expect(bootstrapScale.current('font-weight', 'fw-semibold', null)).toBe('fw-semibold');
    expect(bootstrapScale.current('padding-top', 'pt-md-3', null)).toBeNull();
    expect(bootstrapScale.step('padding-top', 8, 1)).toBe(16);
    expect(bootstrapScale.step('padding-top', 10, -1)).toBe(8);
    expect(bootstrapScale.step('font-size', 16, 1)).toBe(20);
    // Margins step on the spacers too, so every step lands on the scale.
    expect(bootstrapScale.step('margin-top', 16, 1)).toBe(24);
    expect(bootstrapScale.onScale('margin-top', '24px')).toBe(true);
    // Bigger than the scale: up stays put rather than shrinking.
    expect(bootstrapScale.step('padding-top', 64, 1)).toBe(64);
  });
});
