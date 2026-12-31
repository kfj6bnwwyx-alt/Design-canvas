import { describe, expect, it } from 'vitest';
import type { Scope } from '../model/edits.ts';
import { DEVICES } from '../model/viewport.ts';
import { UNKNOWN_PROJECT } from '../shared/project.ts';
import { scaleFor } from './scale.ts';
import { bootstrapScale, bootstrapScaleFor } from './scaleBootstrap.ts';
import { px, rawCss, stepOnLadder, stepOnScale } from './scaleCore.ts';
import { colorGuesses, tailwindScale } from './scaleTailwind.ts';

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

describe('stepOnLadder', () => {
  const ladder = [0, 4, 8, 16, 32];
  it('climbs like a scale, and keeps going by the last gap past the top', () => {
    expect(stepOnLadder(ladder, 8, 1)).toBe(16);
    expect(stepOnLadder(ladder, 32, 1)).toBe(48);
    expect(stepOnLadder(ladder, 100, 1)).toBe(116);
    expect(stepOnLadder(ladder, 100, -1)).toBe(84);
  });
  it('comes back onto the ladder from above', () => {
    expect(stepOnLadder(ladder, 40, -1)).toBe(32);
    expect(stepOnLadder(ladder, 32, -1)).toBe(16);
  });
});

describe('px', () => {
  it('reads plain px lengths only', () => {
    expect(px('16px')).toBe(16);
    expect(px('-4.5px')).toBe(-4.5);
    expect(px('0')).toBe(0);
    expect(px('3.35544e+07px')).toBe(33554400);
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

  it('gives a Bootstrap project the spacers and colours its Sass set', () => {
    const themed = scaleFor({ ...UNKNOWN_PROJECT, css: 'bootstrap', bootstrap: { spacers: [0, 5, 10, 20, 30, 60] } });
    expect(themed).not.toBe(bootstrapScale);
    expect(themed.describe('padding-top', '30px', null)).toBe('pt-4');
  });
});

describe('bootstrapScaleFor', () => {
  // `$spacer: 1.25rem; $primary: #7b2cbf`: pt-4 is 30px, and #0d6efd is no longer the primary colour.
  const themed = bootstrapScaleFor({ spacers: [0, 5, 10, 20, 30, 60], colors: { primary: '#7b2cbf' } });

  it('names a spacing by the project’s spacers, not Bootstrap’s', () => {
    expect(themed.describe('padding-top', '30px', null)).toBe('pt-4');
    expect(themed.describe('margin-left', '5px', null)).toBe('ms-1');
    expect(themed.describe('padding-top', '24px', null)).toBe('24px');
    expect(themed.onScale('padding-top', '24px')).toBe(false);
    expect(themed.onScale('padding-top', '30px')).toBe(true);
  });

  it('steps along the project’s spacers', () => {
    expect(themed.step('padding-top', 30, 1)).toBe(60);
    expect(themed.step('padding-top', 30, -1)).toBe(20);
    expect(themed.step('gap', 20, 1)).toBe(30);
  });

  it('names a colour by the project’s theme colours, and the rest at Bootstrap’s defaults', () => {
    expect(themed.describe('color', 'rgb(123, 44, 191)', null)).toBe('text-primary');
    expect(themed.describe('background-color', 'rgba(123, 44, 191, 0.5)', null)).toBe('bg-primary bg-opacity-50');
    expect(themed.describe('color', 'rgb(13, 110, 253)', null)).toBe('rgb(13, 110, 253)');
    expect(themed.describe('color', 'rgb(25, 135, 84)', null)).toBe('text-success');
  });

  it('names a spacing with a step beyond 5, and reads the class number of any step', () => {
    const wide = bootstrapScaleFor({ spacers: [0, 4, 8, 16, 24, 48, 80] });
    expect(wide.describe('padding-top', '80px', null)).toBe('pt-6');
    expect(wide.current('padding-top', 'pt-6 mb-2', null)).toBe('pt-6');
    expect(wide.step('gap', 48, 1)).toBe(80);
  });

  it('names a custom theme colour, and knows its class as the one to swap', () => {
    const brand = bootstrapScaleFor({ colors: { brand: '#7b2cbf' } });
    expect(brand.describe('color', 'rgb(123, 44, 191)', null)).toBe('text-brand');
    expect(brand.describe('background-color', 'rgba(123, 44, 191, 0.25)', null)).toBe('bg-brand bg-opacity-25');
    expect(brand.current('color', 'fw-bold text-brand', null)).toBe('text-brand');
    expect(brand.current('background-color', 'bg-brand bg-opacity-50', null)).toBe('bg-brand bg-opacity-50');
    expect(bootstrapScaleFor().current('color', 'text-brand', null)).toBeNull();
  });

  it('names the fs-* size the project’s Sass gives, and steps along them', () => {
    const type = bootstrapScaleFor({ fontSizes: [45, 36, 31.5, 27, 22.5, 18] });
    expect(type.describe('font-size', '27px', null)).toBe('fs-4');
    expect(type.describe('font-size', '24px', null)).toBe('24px');
    expect(type.onScale('font-size', '24px')).toBe(false);
    expect(type.step('font-size', 18, 1)).toBe(22.5);
    expect(bootstrapScaleFor().describe('font-size', '24px', null)).toBe('fs-4');
  });

  it('names the corner the project’s Sass gives, and steps along them', () => {
    const corners = bootstrapScaleFor({ radii: { base: 8, lg: 12, pill: 1600 } });
    expect(corners.describe('border-radius', '12px', null)).toBe('rounded-3');
    expect(corners.describe('border-radius', '8px', null)).toBe('rounded');
    expect(corners.describe('border-radius', '6px', null)).toBe('6px');
    expect(corners.describe('border-radius', '4px', null)).toBe('rounded-1');
    expect(corners.describe('border-radius', '9999px', null)).toBe('rounded-pill');
    expect(corners.describe('border-radius', '1000px', null)).toBe('1000px');
    expect(corners.step('border-radius', 8, 1)).toBe(12);
    expect(bootstrapScaleFor().describe('border-radius', '8px', null)).toBe('rounded-3');
  });

  it('is Bootstrap’s own scale with no theme', () => {
    expect(bootstrapScaleFor().describe('padding-top', '24px', null)).toBe('pt-4');
    expect(bootstrapScaleFor({}).describe('color', 'rgb(13, 110, 253)', null)).toBe('text-primary');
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

  it('names and steps through the theme radii', () => {
    const custom = tailwindScale({ version: 4, radius: { card: 10, lg: 9 } });
    expect(custom.describe('border-radius', '10px', null)).toBe('rounded-card');
    expect(custom.describe('border-radius', '9px', null)).toBe('rounded-lg');
    expect(custom.onScale('border-radius', '10px')).toBe(true);
    expect(custom.step('border-radius', 9, 1)).toBe(10);
    expect(custom.current('border-radius', 'p-2 rounded-card', null)).toBe('rounded-card');
    expect(tw.describe('border-radius', '10px', null)).toBe('rounded-[10px]');
  });

  // A Tailwind 4 `text-xl` is `font-size: var(--text-xl)`: a step along the theme swaps one theme variable for another.
  it('names the theme variable a named size or radius is, and no other class', () => {
    expect(tw.themeToken?.('font-size', '20px')).toBe('--text-xl');
    expect(tw.themeToken?.('border-radius', '8px')).toBe('--radius-lg');
    expect(tw.themeToken?.('font-size', '15px')).toBeUndefined();
    expect(tw.themeToken?.('border-radius', '7px')).toBeUndefined();
    // `rounded-none` and `rounded-full` aren't variables, spacing is one `--spacing` for every step.
    expect(tw.themeToken?.('border-radius', '0px')).toBeUndefined();
    expect(tw.themeToken?.('border-radius', '9999px')).toBeUndefined();
    expect(tw.themeToken?.('padding-top', '16px')).toBeUndefined();
    const custom = tailwindScale({ version: 4, text: { hero: 64 }, radius: { card: 10 } });
    expect(custom.themeToken?.('font-size', '64px')).toBe('--text-hero');
    expect(custom.themeToken?.('border-radius', '10px')).toBe('--radius-card');
    expect(tailwindScale({ version: 3 }).themeToken?.('font-size', '20px')).toBeUndefined();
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

describe('tailwindScale on classes named like what every object has', () => {
  const tw = tailwindScale({ version: 4 });

  it('takes `rounded-constructor` and `text-toString` for no radius and no size', () => {
    expect(tw.current('border-radius', 'rounded-constructor', null)).toBeNull();
    expect(tw.current('font-size', 'text-toString', null)).toBeNull();
  });
});

describe('tailwindScale colours with alpha', () => {
  const v3 = tailwindScale({ version: 3 });
  const v4 = tailwindScale({ version: 4 });

  it('keeps the alpha as the modifier, on the scale where Tailwind has one', () => {
    expect(v4.describe('background-color', 'rgba(31, 111, 235, 0.5)', null)).toBe('bg-[#1f6feb]/50');
    expect(v4.describe('color', 'rgba(31, 111, 235, 0.37)', null)).toBe('text-[#1f6feb]/37');
    expect(v3.describe('color', 'rgba(31, 111, 235, 0.3)', null)).toBe('text-[#1f6feb]/30');
    // v3 only has steps like 30 and 40.
    expect(v3.describe('color', 'rgba(31, 111, 235, 0.37)', null)).toBe('text-[#1f6feb]/[0.37]');
    expect(v4.describe('color', 'rgba(31, 111, 235, 0.375)', null)).toBe('text-[#1f6feb]/[0.375]');
  });

  it('leaves an opaque colour, nothing at all, and what is not rgb() as they were', () => {
    expect(v4.describe('background-color', 'rgb(31, 111, 235)', null)).toBe('bg-[#1f6feb]');
    expect(v4.describe('background-color', 'rgba(0, 0, 0, 0)', null)).toBe('bg-transparent');
    expect(v4.describe('color', 'oklch(0.637 0.237 25.331 / 0.5)', null)).toBe(
      'text-[oklch(0.637_0.237_25.331_/_0.5)]',
    );
  });

  it('writes a hex colour’s alpha as the same modifier, and another notation whole', () => {
    expect(v4.describe('background-color', '#1f6feb80', null)).toBe('bg-[#1f6feb]/50');
    expect(v3.describe('background-color', '#1f6feb80', null)).toBe('bg-[#1f6feb]/50');
    expect(v4.describe('background-color', 'oklch(0.72 0.11 75 / 0.5)', null)).toBe('bg-[oklch(0.72_0.11_75_/_0.5)]');
    expect(v4.describe('color', 'hsl(222 47% 11%)', null)).toBe('text-[hsl(222_47%_11%)]');
  });

  it('keeps the name of a palette colour when only its alpha changes', () => {
    const named = tailwindScale({ version: 4, colors: ['brand', 'brand-500'] });
    const was = (cls: string | null, value = 'rgba(31, 111, 235, 0.5)') => ({ cls, value });
    const alpha = (to: string, w: ReturnType<typeof was>, at: Scope | null = null) =>
      named.describe('background-color', to, at, w);
    expect(alpha('rgba(31, 111, 235, 0.3)', was('bg-brand/50'))).toBe('bg-brand/30');
    expect(alpha('rgba(31, 111, 235, 0.375)', was('bg-brand/50'))).toBe('bg-brand/[0.375]');
    // Opaque again is the plain name; from opaque, the modifier is added.
    expect(alpha('rgba(31, 111, 235, 1)', was('bg-brand/50'))).toBe('bg-brand');
    expect(alpha('rgba(31, 111, 235, 0.4)', was('bg-brand-500', 'rgb(31, 111, 235)'))).toBe('bg-brand-500/40');
    expect(named.describe('color', 'rgba(31, 111, 235, 0.3)', null, was('text-brand/50'))).toBe('text-brand/30');
    // A colour's own rounding is no change of colour.
    expect(alpha('rgba(31, 111, 236, 0.3)', was('bg-brand/50'))).toBe('bg-brand/30');
    // The variant of the scope stays in front.
    expect(alpha('rgba(31, 111, 235, 0.3)', was('md:max-xl:bg-brand/50'), scope('Tablet'))).toBe(
      'md:max-xl:bg-brand/30',
    );
  });

  it('keeps a v4 variable shorthand when only its alpha changes', () => {
    const was = (cls: string, value = 'rgba(31, 111, 235, 0.5)') => ({ cls, value });
    const to = (value: string, w: ReturnType<typeof was>) => v4.describe('background-color', value, null, w);
    expect(to('rgba(31, 111, 235, 0.3)', was('bg-(--surface)/50'))).toBe('bg-(--surface)/30');
    expect(to('rgba(31, 111, 235, 1)', was('bg-(--surface)/50'))).toBe('bg-(--surface)');
    expect(to('rgba(31, 111, 235, 0.4)', was('bg-(--surface)', 'rgb(31, 111, 235)'))).toBe('bg-(--surface)/40');
    // Another colour is written as itself.
    expect(to('rgba(200, 0, 0, 0.3)', was('bg-(--surface)/50'))).toBe('bg-[#c80000]/30');
  });

  it('does not keep the name for another vivid colour that clips to the same one', () => {
    const named = tailwindScale({ version: 4, colors: ['brand'] });
    const was = { cls: 'bg-brand/50', value: 'oklch(0.50 0.2 120 / 0.5)' };
    expect(named.describe('background-color', 'oklch(0.50 0.2 120 / 0.3)', null, was)).toBe('bg-brand/30');
    expect(named.describe('background-color', 'oklch(0.50 0.24 120 / 0.5)', null, was)).toBe(
      'bg-[oklch(0.50_0.24_120_/_0.5)]',
    );
  });

  it('writes the new colour as before when the colour changed, or the class names none', () => {
    const named = tailwindScale({ version: 4, colors: ['brand'] });
    const w = (cls: string | null) => ({ cls, value: 'rgba(31, 111, 235, 0.5)' });
    expect(named.describe('background-color', 'rgba(200, 0, 0, 0.3)', null, w('bg-brand/50'))).toBe('bg-[#c80000]/30');
    expect(named.describe('background-color', 'rgba(31, 111, 235, 0.3)', null, w('bg-[#1f6feb]/50'))).toBe(
      'bg-[#1f6feb]/30',
    );
    expect(named.describe('background-color', 'rgba(31, 111, 235, 0.3)', null, w(null))).toBe('bg-[#1f6feb]/30');
    // v3 has the same modifier for a palette name, on the steps it has.
    const v3 = tailwindScale({ version: 3, colors: ['brand'] });
    expect(v3.describe('color', 'rgba(31, 111, 235, 0.3)', null, { cls: 'text-brand/50', value: w(null).value })).toBe(
      'text-brand/30',
    );
    expect(v3.describe('color', 'rgba(31, 111, 235, 0.37)', null, { cls: 'text-brand/50', value: w(null).value })).toBe(
      'text-brand/[0.37]',
    );
  });

  it('finds the class that set a colour with alpha', () => {
    expect(v4.current('background-color', 'p-2 bg-[#1f6feb]/50', null)).toBe('bg-[#1f6feb]/50');
    expect(v4.current('color', 'text-[#1f6feb]/[0.375]', null)).toBe('text-[#1f6feb]/[0.375]');
  });
});

describe('tailwindScale with the project palette', () => {
  const palette = tailwindScale({ version: 4, colors: ['primary', 'brand-500', 'left-panel', 'noise'] });
  const plain = tailwindScale({ version: 4 });

  it('takes a name in the palette as a colour, even one that looks like another utility', () => {
    expect(palette.current('background-color', 'p-2 bg-left-panel', null)).toBe('bg-left-panel');
    expect(palette.current('color', 'text-brand-500/80 text-sm', null)).toBe('text-brand-500/80');
    expect(palette.current('background-color', 'bg-primary', null)).toBe('bg-primary');
    // `noise` is the project's colour here, but a plugin's utility in a project that has no such colour.
    expect(palette.current('background-color', 'bg-noise', null)).toBe('bg-noise');
  });

  it('falls back to the families that are not colours for a name it does not know', () => {
    expect(palette.current('background-color', 'bg-gradient-to-r bg-cover', null)).toBeNull();
    expect(palette.current('background-color', 'bg-red-500', null)).toBe('bg-red-500');
    expect(plain.current('background-color', 'bg-left-panel', null)).toBeNull();
    expect(plain.current('background-color', 'bg-primary', null)).toBe('bg-primary');
  });

  it('keeps a text size a size, and a palette name a colour, under text-', () => {
    expect(palette.current('color', 'text-lg', null)).toBeNull();
    expect(palette.current('font-size', 'text-primary text-lg', null)).toBe('text-lg');
  });
});

describe('tailwindScale with a palette read in whole', () => {
  const whole = tailwindScale({ version: 4, colors: ['primary', 'brand-500'], paletteRead: true });
  const v3 = tailwindScale({ version: 3, colors: ['primary'], paletteRead: true });
  const unread = tailwindScale({ version: 4, colors: ['primary'] });

  it('does not take a plugin or theme utility for a colour', () => {
    // `bg-noise` came back as the colour class, so `from` was the utility and an edit would replace it.
    expect(whole.current('background-color', 'bg-noise', null)).toBeNull();
    expect(whole.current('background-color', 'bg-noise bg-white', null)).toBe('bg-white');
    expect(whole.current('background-color', 'bg-hero-pattern p-2', null)).toBeNull();
    expect(whole.current('color', 'text-shadow-sm text-sm', null)).toBeNull();
    expect(whole.current('background-color', 'bg-red', null)).toBeNull();
    expect(v3.current('background-color', 'bg-noise', null)).toBeNull();
  });

  it("still takes the palette, Tailwind's own colours and every arbitrary form", () => {
    expect(whole.current('background-color', 'bg-primary', null)).toBe('bg-primary');
    expect(whole.current('background-color', 'bg-brand-500/50', null)).toBe('bg-brand-500/50');
    expect(whole.current('background-color', 'bg-red-500/50', null)).toBe('bg-red-500/50');
    expect(whole.current('background-color', 'bg-slate-950', null)).toBe('bg-slate-950');
    expect(whole.current('background-color', 'bg-mauve-100', null)).toBe('bg-mauve-100');
    expect(v3.current('background-color', 'bg-mauve-100', null)).toBeNull();
    for (const cls of ['bg-black', 'bg-white', 'bg-transparent', 'bg-current', 'bg-inherit']) {
      expect(whole.current('background-color', cls, null), cls).toBe(cls);
    }
    for (const cls of ['bg-[#fff]', 'bg-(--x)', 'bg-[var(--x)]', 'bg-[color:var(--x)]', 'bg-[rgb(1_2_3)]/50']) {
      expect(whole.current('background-color', cls, null), cls).toBe(cls);
    }
    expect(whole.current('color', 'text-red-500 text-lg', null)).toBe('text-red-500');
  });

  it("keeps today's reading when the palette was not read in whole", () => {
    expect(unread.current('background-color', 'bg-noise', null)).toBe('bg-noise');
    expect(unread.current('background-color', 'bg-daisy', null)).toBe('bg-daisy');
    expect(unread.current('background-color', 'bg-gradient-to-r bg-cover', null)).toBeNull();
  });
});

describe('tailwindScale where the live page was asked about a colour name', () => {
  const theme = { version: 4 as const, colors: ['primary'] };
  const asked = (answers: Record<string, boolean>) => tailwindScale(theme, new Map(Object.entries(answers)));

  it('takes what the page says: a name that sets no colour is no colour, one that does is', () => {
    const scale = asked({ 'bg-noise': false, 'bg-sand': true, 'text-hero': false });
    expect(scale.current('background-color', 'bg-noise', null)).toBeNull();
    expect(scale.current('background-color', 'bg-noise bg-sand', null)).toBe('bg-sand');
    expect(scale.current('color', 'text-hero', null)).toBeNull();
  });

  it('keeps today’s reading for a name it was not asked about', () => {
    const scale = asked({ 'bg-noise': false });
    expect(scale.current('background-color', 'bg-daisy', null)).toBe('bg-daisy');
    expect(tailwindScale(theme).current('background-color', 'bg-noise', null)).toBe('bg-noise');
  });

  it('asks about a name only as the prefix it was asked as', () => {
    const scale = asked({ 'bg-noise': false });
    expect(scale.current('color', 'text-noise', null)).toBe('text-noise');
  });

  it('never lets the page overrule the theme’s palette or Tailwind’s own colours', () => {
    const scale = asked({ 'bg-primary': false, 'bg-red-500': false, 'bg-white': false });
    expect(scale.current('background-color', 'bg-primary', null)).toBe('bg-primary');
    expect(scale.current('background-color', 'bg-red-500', null)).toBe('bg-red-500');
    expect(scale.current('background-color', 'bg-white', null)).toBe('bg-white');
  });

  it('is not asked where the palette is known to be whole', () => {
    expect(colorGuesses({ version: 4, paletteRead: true }, 'bg-noise')).toEqual([]);
    const whole = tailwindScale({ version: 4, paletteRead: true }, new Map([['bg-noise', true]]));
    expect(whole.current('background-color', 'bg-noise', null)).toBeNull();
  });
});

describe('colorGuesses', () => {
  const theme = { version: 4 as const, colors: ['primary'] };

  it('names the bg and text classes whose colour-ness is a guess', () => {
    expect(colorGuesses(theme, 'p-4 bg-noise text-hero hover:bg-sand/50 md:bg-noise')).toEqual([
      { cls: 'bg-noise', prop: 'background-color' },
      { cls: 'text-hero', prop: 'color' },
      { cls: 'bg-sand', prop: 'background-color' },
    ]);
  });

  it('leaves out what the theme, Tailwind or its other utilities already tell', () => {
    const classes = 'bg-primary bg-red-500 bg-white text-lg bg-cover text-center bg-[#fff] bg-(--x) text-balance';
    expect(colorGuesses(theme, classes)).toEqual([]);
  });
});

describe('tailwindScale v4 with named spacing steps', () => {
  const custom = tailwindScale({ version: 4, spacingNames: { gutter: 40, wide: 75 } });

  it('names a step, on the scale, in every spacing prefix', () => {
    expect(custom.describe('padding-top', '75px', null)).toBe('pt-wide');
    expect(custom.describe('margin-top', '-75px', null)).toBe('-mt-wide');
    expect(custom.describe('gap', '75px', null)).toBe('gap-wide');
    expect(custom.describe('width', '75px', null)).toBe('w-wide');
    expect(custom.onScale('padding-top', '75px')).toBe(true);
  });

  it('keeps the numeric steps, and steps through the names as well', () => {
    expect(custom.describe('padding-top', '16px', null)).toBe('pt-4');
    expect(custom.describe('padding-top', '13px', null)).toBe('pt-3.25');
    expect(custom.step('padding-top', 72, 1)).toBe(75);
    expect(custom.step('padding-top', 75, 1)).toBe(80);
    expect(custom.step('padding-top', 75, -1)).toBe(64);
  });

  it('finds the class that set it', () => {
    expect(custom.current('padding-top', 'p-2 pt-wide', null)).toBe('pt-wide');
  });

  it('names the token a step is', () => {
    expect(custom.describe('padding-top', 'var(--spacing-wide)', null)).toBe('pt-wide');
    expect(custom.describe('padding-top', 'var(--spacing-nope)', null)).toBe('pt-(--spacing-nope)');
    expect(custom.describe('padding-top', 'var(--spacing)', null)).toBe('pt-(--spacing)');
  });
});

describe('tailwindScale v3 with its own spacing keys', () => {
  const custom = tailwindScale({ version: 3, spacingKeys: { '18': 72, '4': 20, gutter: 30 }, text: { hero: 64 } });
  it('names a project key, and gives up a default key the project changed', () => {
    expect(custom.describe('padding-top', '72px', null)).toBe('pt-18');
    expect(custom.describe('padding-top', '30px', null)).toBe('pt-gutter');
    expect(custom.describe('margin-top', '-30px', null)).toBe('-mt-gutter');
    expect(custom.describe('padding-top', '20px', null)).toBe('pt-4');
    // `p-4` is 20px in this project, so 16px is no key.
    expect(custom.describe('padding-top', '16px', null)).toBe('pt-[16px]');
    expect(custom.onScale('padding-top', '16px')).toBe(false);
    expect(custom.describe('font-size', '64px', null)).toBe('text-hero');
  });

  it('steps through the project keys', () => {
    expect(custom.step('padding-top', 28, 1)).toBe(30);
    // 16px was `4`, now 20px, so 16px is between 14 and 20.
    expect(custom.step('padding-top', 16, 1)).toBe(20);
    expect(custom.step('padding-top', 20, -1)).toBe(14);
    expect(custom.step('padding-top', 30, 1)).toBe(32);
    expect(custom.step('width', 64, 1)).toBe(72);
  });
});

// The shapes a real Tailwind 3.4.19 build gave for a config with `theme.borderRadius` set outside `extend`: its own
// `rounded-xl`, `-2xl` and `-3xl` are not classes there, and `rounded-md` isn't either.
describe('tailwindScale v3 with tables the config replaces', () => {
  const radius = { none: 0, sm: 3, '': 6, lg: 10, full: 9999, pill: 20 };
  const own = tailwindScale({ version: 3, radius, replaces: ['radius'] });

  it('names only the radii the config has', () => {
    expect(own.describe('border-radius', '10px', null)).toBe('rounded-lg');
    expect(own.describe('border-radius', '6px', null)).toBe('rounded');
    expect(own.describe('border-radius', '12px', null)).toBe('rounded-[12px]');
    expect(own.describe('border-radius', '24px', null)).toBe('rounded-[24px]');
    expect(own.onScale('border-radius', '12px')).toBe(false);
    expect(own.onScale('border-radius', '20px')).toBe(true);
  });

  it('steps through those radii, and past the biggest to `full` when the config has it', () => {
    expect(own.step('border-radius', 10, 1)).toBe(20);
    expect(own.step('border-radius', 20, 1)).toBe(9999);
    expect(own.step('border-radius', 20, -1)).toBe(10);
    expect(own.describe('border-radius', '9999px', null)).toBe('rounded-full');
  });

  it('has no `rounded-full` when the config left it out', () => {
    const noFull = tailwindScale({ version: 3, radius: { none: 0, lg: 10 }, replaces: ['radius'] });
    expect(noFull.describe('border-radius', '9999px', null)).toBe('rounded-[9999px]');
    expect(noFull.step('border-radius', 10, 1)).toBe(10);
  });

  it('still has Tailwind’s radii when the config only extends them', () => {
    const extended = tailwindScale({ version: 3, radius: { pill: 20 } });
    expect(extended.describe('border-radius', '12px', null)).toBe('rounded-xl');
  });

  it('names only the font sizes, breakpoints and spacing keys the config has', () => {
    const sizes = tailwindScale({ version: 3, text: { sm: 13, display: 48 }, replaces: ['text'] });
    expect(sizes.describe('font-size', '16px', null)).toBe('text-[16px]');
    expect(sizes.describe('font-size', '48px', null)).toBe('text-display');
    expect(sizes.step('font-size', 13, 1)).toBe(48);

    const screens = tailwindScale({ version: 3, breakpoints: { tablet: 640 }, replaces: ['breakpoints'] });
    expect(screens.describe('padding-top', '16px', scope('Tablet'))).toBe('min-[768px]:max-[1280px]:pt-4');

    const spacing = tailwindScale({ version: 3, spacingKeys: { '4': 16, '8': 32 }, replaces: ['spacing'] });
    expect(spacing.describe('padding-top', '16px', null)).toBe('pt-4');
    expect(spacing.describe('padding-top', '12px', null)).toBe('pt-[12px]');
    expect(spacing.describe('padding-top', '1px', null)).toBe('pt-[1px]');
    expect(spacing.onScale('padding-top', '12px')).toBe(false);
    expect(spacing.step('padding-top', 16, 1)).toBe(32);
  });

  it('takes only the config’s colours for colours, not Tailwind’s own, when the palette is whole', () => {
    const colors = tailwindScale({ version: 3, colors: ['ink'], paletteRead: true, replaces: ['colors'] });
    expect(colors.current('background-color', 'p-2 bg-ink', null)).toBe('bg-ink');
    expect(colors.current('background-color', 'p-2 bg-red-500', null)).toBeNull();
    expect(colors.current('background-color', 'p-2 bg-white', null)).toBeNull();
    expect(colors.describe('background-color', 'transparent', null)).toBe('bg-[transparent]');
    const kept = tailwindScale({ version: 3, colors: ['ink', 'transparent'], paletteRead: true, replaces: ['colors'] });
    expect(kept.describe('background-color', 'rgba(0, 0, 0, 0)', null)).toBe('bg-transparent');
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
  it('names the theme colours and corners the default theme has, and swaps the class that set them', () => {
    expect(bootstrapScale.describe('color', 'rgb(13, 110, 253)', null)).toBe('text-primary');
    expect(bootstrapScale.describe('background-color', 'rgb(25, 135, 84)', null)).toBe('bg-success');
    expect(bootstrapScale.describe('background-color', 'rgba(0, 0, 0, 0)', null)).toBe('bg-transparent');
    expect(bootstrapScale.describe('color', 'rgb(1, 2, 3)', null)).toBe('rgb(1, 2, 3)');
    expect(bootstrapScale.onScale('color', 'rgb(1, 2, 3)')).toBe(true);
    expect(bootstrapScale.current('color', 'lead text-center text-primary', null)).toBe('text-primary');
    expect(bootstrapScale.current('color', 'text-center', null)).toBeNull();
    expect(bootstrapScale.current('color', 'text-body-secondary', null)).toBe('text-body-secondary');
    expect(bootstrapScale.current('background-color', 'card bg-light', null)).toBe('bg-light');
    // A theme colour with alpha: the colour's class and an opacity class, where Bootstrap has the step.
    expect(bootstrapScale.describe('color', 'rgba(13, 110, 253, 0.5)', null)).toBe('text-primary text-opacity-50');
    expect(bootstrapScale.describe('color', 'rgba(13, 110, 253, 0.25)', null)).toBe('text-primary text-opacity-25');
    expect(bootstrapScale.describe('background-color', 'rgba(25, 135, 84, 0.1)', null)).toBe(
      'bg-success bg-opacity-10',
    );
    expect(bootstrapScale.describe('background-color', 'rgba(25, 135, 84, 0.75)', null)).toBe(
      'bg-success bg-opacity-75',
    );
    // Not one of its steps (text has no 10), or not a theme colour: raw CSS.
    expect(bootstrapScale.describe('color', 'rgba(13, 110, 253, 0.1)', null)).toBe('rgba(13, 110, 253, 0.1)');
    expect(bootstrapScale.describe('color', 'rgba(13, 110, 253, 0.37)', null)).toBe('rgba(13, 110, 253, 0.37)');
    expect(bootstrapScale.describe('color', 'rgba(1, 2, 3, 0.5)', null)).toBe('rgba(1, 2, 3, 0.5)');
    // The opacity class comes off with the colour's.
    expect(bootstrapScale.current('color', 'lead text-primary text-opacity-50', null)).toBe(
      'text-primary text-opacity-50',
    );
    expect(bootstrapScale.current('background-color', 'card bg-light bg-opacity-25', null)).toBe(
      'bg-light bg-opacity-25',
    );
    expect(bootstrapScale.current('color', 'text-opacity-50', null)).toBeNull();
    // Text has no `bg-opacity` step, nor a background a `text-opacity` one.
    expect(bootstrapScale.current('color', 'text-primary bg-opacity-50', null)).toBe('text-primary');
    expect(bootstrapScale.describe('border-radius', '8px', null)).toBe('rounded-3');
    expect(bootstrapScale.describe('border-radius', '6px', null)).toBe('rounded');
    expect(bootstrapScale.describe('border-radius', '3.35544e+07px', null)).toBe('rounded-pill');
    expect(bootstrapScale.describe('border-radius', '50%', null)).toBe('rounded-circle');
    expect(bootstrapScale.describe('border-radius', '10px', null)).toBe('10px');
    expect(bootstrapScale.current('border-radius', 'btn rounded-3', null)).toBe('rounded-3');
    expect(bootstrapScale.current('border-radius', 'rounded-top', null)).toBe('rounded-top');
    expect(bootstrapScale.step('border-radius', 8, 1)).toBe(16);
    expect(bootstrapScale.describe('color', 'rgb(13, 110, 253)', scope('Tablet'))).toBe('rgb(13, 110, 253)');
  });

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

describe('the other properties', () => {
  const tw = tailwindScale({ version: 4 });
  const tw3 = tailwindScale({ version: 3 });

  it('names keywords as their Tailwind class', () => {
    expect(tw.describe('overflow', 'hidden', null)).toBe('overflow-hidden');
    expect(tw.describe('visibility', 'hidden', null)).toBe('invisible');
    expect(tw.describe('flex-direction', 'column', null)).toBe('flex-col');
    expect(tw.describe('justify-content', 'space-between', null)).toBe('justify-between');
    expect(tw.onScale('overflow', 'hidden')).toBe(true);
  });

  it('uses an arbitrary property for a keyword with no class', () => {
    expect(tw.describe('overflow', 'visible hidden', null)).toBe('[overflow:visible_hidden]');
    expect(tw.onScale('overflow', 'visible hidden')).toBe(false);
  });

  it('names the utilities that used to come out arbitrary', () => {
    expect(tw.describe('justify-content', 'normal', null)).toBe('justify-normal');
    expect(tw.describe('text-align', 'start', null)).toBe('text-start');
    expect(tw.describe('width', 'auto', null)).toBe('w-auto');
    expect(tw.describe('height', '100%', null)).toBe('h-full');
    expect(tw.describe('width', '50%', null)).toBe('w-1/2');
    expect(tw.describe('width', '100vw', null)).toBe('w-screen');
    expect(tw.describe('display', 'none', null)).toBe('hidden');
    expect(tw.describe('overflow', 'auto', null)).toBe('overflow-auto');
    for (const [prop, value] of [
      ['justify-content', 'normal'],
      ['text-align', 'start'],
      ['width', 'auto'],
      ['height', '100%'],
    ] as const) {
      expect(tw.onScale(prop, value)).toBe(true);
    }
  });

  it("sees every class that sets a keyword, so the old one doesn't stay and conflict", () => {
    expect(tw.current('overflow', 'overflow-auto', null)).toBe('overflow-auto');
    expect(tw.current('overflow', 'overflow-x-hidden', null)).toBe('overflow-x-hidden');
    expect(tw.current('overflow', 'overflow-y-scroll p-2', null)).toBe('overflow-y-scroll');
    expect(tw.current('display', 'hidden', null)).toBe('hidden');
    expect(tw.current('display', 'inline-grid', null)).toBe('inline-grid');
    expect(tw.current('display', 'hidden md:block', null)).toBe('hidden');
    expect(tw.current('visibility', 'collapse', null)).toBe('collapse');
    expect(tw.current('justify-content', 'justify-normal', null)).toBe('justify-normal');
    expect(tw.current('text-align', 'text-start', null)).toBe('text-start');
  });

  it('finds the class that sets it today', () => {
    expect(tw.current('overflow', 'p-2 overflow-hidden', null)).toBe('overflow-hidden');
    expect(tw.current('display', 'md:flex block', null)).toBe('block');
    expect(tw.current('text-align', 'text-sm text-center', null)).toBe('text-center');
    expect(tw.current('overflow', 'p-2', null)).toBeNull();
  });

  it('keeps text sizes, alignment and colours apart, though all are text-*', () => {
    const classes = 'text-sm text-center text-red-500';
    expect(tw.current('font-size', classes, null)).toBe('text-sm');
    expect(tw.current('text-align', classes, null)).toBe('text-center');
    expect(tw.current('color', classes, null)).toBe('text-red-500');
  });

  it("doesn't take a background image for a colour", () => {
    expect(tw.current('background-color', 'bg-cover bg-blue-500', null)).toBe('bg-blue-500');
    expect(tw.current('background-color', 'bg-gradient-to-r', null)).toBeNull();
  });

  it('sizes on the spacing scale', () => {
    expect(tw.describe('width', '48px', null)).toBe('w-12');
    expect(tw.describe('height', '13.5px', null)).toBe('h-[13.5px]');
    expect(tw.current('width', 'w-full', null)).toBe('w-full');
    expect(tw.current('height', 'size-4 h-auto', null)).toBe('h-auto');
  });

  it('steps real sizes both ways, past where the spacing keys end', () => {
    expect(tw.step('width', 1280, 1)).toBe(1344);
    expect(tw.step('width', 1280, -1)).toBe(1216);
    expect(tw.step('width', 384, 1)).toBe(416);
    expect(tw.step('height', 48, 1)).toBe(56);
    expect(tw.step('width', 3840, 1)).toBe(3968);
    expect(tw.step('width', 5000, 1)).toBe(5128);
    expect(tw.describe('width', '1280px', null)).toBe('w-320');
    expect(tw.onScale('width', '1344px')).toBe(true);
    expect(tw3.step('width', 1280, 1)).toBe(1344);
  });

  it('v3 has no size classes past w-96, so above that there is no scale to be off', () => {
    expect(tw3.describe('width', '384px', null)).toBe('w-96');
    expect(tw3.describe('width', '1280px', null)).toBe('w-[1280px]');
    expect(tw3.onScale('width', '1280px')).toBe(true);
    expect(tw3.onScale('width', '100px')).toBe(false);
  });

  it('opacity by fives', () => {
    expect(tw.describe('opacity', '0.5', null)).toBe('opacity-50');
    expect(tw.describe('opacity', '50%', null)).toBe('opacity-50');
    expect(tw.describe('opacity', '0.33', null)).toBe('opacity-[0.33]');
    expect(tw.onScale('opacity', '0.33')).toBe(false);
  });

  it('keeps an out-of-range opacity off the scale', () => {
    expect(tw.describe('opacity', '2', null)).toBe('opacity-[2]');
    expect(tw.onScale('opacity', '2')).toBe(false);
  });

  it('steps opacity through each framework, in percent', () => {
    expect(tw.step('opacity', 50, 1)).toBe(55);
    expect(tw.step('opacity', 33, 1)).toBe(35);
    expect(tw.step('opacity', 100, 1)).toBe(100);
    expect(bootstrapScale.step('opacity', 50, 1)).toBe(75);
    expect(bootstrapScale.step('opacity', 33, -1)).toBe(25);
    expect(rawCss.step('opacity', 50, 1)).toBe(55);
  });

  it('weights by number or name', () => {
    expect(tw.describe('font-weight', 'bold', null)).toBe('font-bold');
    expect(bootstrapScale.describe('font-weight', 'bold', null)).toBe('fw-bold');
  });

  it('radii by the names each version has', () => {
    expect(tw.describe('border-radius', '4px', null)).toBe('rounded-sm');
    expect(tw3.describe('border-radius', '2px', null)).toBe('rounded-sm');
    expect(tw.describe('border-radius', '5px', null)).toBe('rounded-[5px]');
    expect(tw.step('border-radius', 8, 1)).toBe(12);
  });

  it('radii that Tailwind names beyond its list', () => {
    expect(tw.describe('border-radius', '9999px', null)).toBe('rounded-full');
    expect(tw3.describe('border-radius', '9999px', null)).toBe('rounded-full');
    expect(tw.describe('border-radius', '3.35544e+07px', null)).toBe('rounded-full');
    expect(tw.onScale('border-radius', '9999px')).toBe(true);
    expect(tw.step('border-radius', 32, 1)).toBe(9999);
    expect(tw3.describe('border-radius', '4px', null)).toBe('rounded');
    expect(tw.describe('border-radius', '50%', null)).toBe('rounded-[50%]');
    expect(tw3.current('border-radius', 'p-2 rounded', null)).toBe('rounded');
    expect(tw.current('border-radius', 'rounded-full', null)).toBe('rounded-full');
  });

  it("colours as hex, unflagged: it can't see the palette, so it can't call one off it", () => {
    expect(tw.describe('background-color', 'rgb(31, 111, 235)', null)).toBe('bg-[#1f6feb]');
    expect(tw.onScale('background-color', 'rgb(31, 111, 235)')).toBe(true);
    expect(tw.describe('color', '#FF0000', null)).toBe('text-[#FF0000]');
    expect(tw.describe('color', 'oklch(0.5 0.1 200)', null)).toBe('text-[oklch(0.5_0.1_200)]');
  });

  it('keeps a colour’s alpha', () => {
    expect(tw.describe('color', 'rgba(0, 0, 0, 0.5)', null)).toBe('text-[#000000]/50');
    expect(tw.describe('color', 'rgba(1, 2, 3, 1)', null)).toBe('text-[#010203]');
  });

  it('names the colours every Tailwind has', () => {
    expect(tw.describe('background-color', 'rgba(0, 0, 0, 0)', null)).toBe('bg-transparent');
    expect(tw.describe('color', 'currentColor', null)).toBe('text-current');
  });

  it('recognises colours, and nothing else, as the class that sets one', () => {
    for (const cls of [
      'bg-red-500',
      'bg-red-500/50',
      'bg-brand',
      'bg-muted-foreground',
      'bg-white',
      'bg-transparent',
    ]) {
      expect(tw.current('background-color', cls, null)).toBe(cls);
    }
    for (const cls of [
      'bg-[#fff]',
      'bg-[rgb(1,2,3)]',
      'bg-[oklch(0.5_0.1_200)]',
      'bg-[var(--brand)]',
      'bg-(--brand)',
    ]) {
      expect(tw.current('background-color', cls, null)).toBe(cls);
    }
    for (const cls of [
      'bg-linear-to-r',
      'bg-gradient-to-r',
      'bg-radial',
      'bg-conic-180',
      'bg-opacity-50',
      'bg-[url(/a.png)]',
      'bg-[image:var(--x)]',
      'bg-[length:10px]',
      'bg-no-repeat',
      'bg-clip-text',
      'bg-blend-multiply',
    ]) {
      expect(tw.current('background-color', cls, null)).toBeNull();
    }
    expect(tw.current('color', 'text-shadow-lg', null)).toBeNull();
    expect(tw.current('color', 'text-shadow-lg text-foreground', null)).toBe('text-foreground');
    expect(tw.current('color', 'text-[15px]', null)).toBeNull();
    expect(tw.current('color', 'text-sm/6', null)).toBeNull();
    expect(tw.current('font-size', 'text-sm/6', null)).toBe('text-sm/6');
    expect(tw.current('color', 'text-wrap text-balance text-ellipsis', null)).toBeNull();
    expect(tw.current('color', 'text-[color:var(--x)]', null)).toBe('text-[color:var(--x)]');
    expect(tw.current('font-size', 'text-[length:var(--x)]', null)).toBe('text-[length:var(--x)]');
  });

  it('keeps a device scope', () => {
    expect(tw.describe('overflow', 'hidden', { breakpoint: 'Tablet', media: '(min-width: 768px)' })).toBe(
      'md:overflow-hidden',
    );
  });

  it('Bootstrap: utilities where it has them, and raw CSS without a warning where it has none', () => {
    expect(bootstrapScale.describe('overflow', 'hidden', null)).toBe('overflow-hidden');
    expect(bootstrapScale.describe('display', 'flex', null)).toBe('d-flex');
    expect(bootstrapScale.describe('opacity', '0.5', null)).toBe('opacity-50');
    expect(bootstrapScale.describe('opacity', '0.4', null)).toBe('0.4');
    expect(bootstrapScale.onScale('opacity', '0.4')).toBe(false);
    expect(bootstrapScale.describe('width', '100px', null)).toBe('100px');
    expect(bootstrapScale.onScale('width', '100px')).toBe(true);
    expect(bootstrapScale.current('display', 'p-2 d-flex', null)).toBe('d-flex');
    expect(bootstrapScale.current('display', 'd-none', null)).toBe('d-none');
    expect(bootstrapScale.current('overflow', 'overflow-x-auto', null)).toBe('overflow-x-auto');
  });

  it('Bootstrap: sizes are raw, in naming and in stepping alike', () => {
    expect(bootstrapScale.step('width', 200, 1)).toBe(201);
    expect(bootstrapScale.step('width', 200, -1)).toBe(199);
    expect(bootstrapScale.step('height', 1280, 10)).toBe(1290);
    expect(bootstrapScale.step('width', 0, -1)).toBe(0);
  });

  it('Bootstrap: its size utilities are known, though px is raw', () => {
    expect(bootstrapScale.describe('width', '100%', null)).toBe('w-100');
    expect(bootstrapScale.describe('height', '50%', null)).toBe('h-50');
    expect(bootstrapScale.describe('width', 'auto', null)).toBe('w-auto');
    expect(bootstrapScale.current('width', 'card w-100', null)).toBe('w-100');
  });
});

describe('tailwindScale v4 with names the theme resets', () => {
  const bg = (scale: ReturnType<typeof tailwindScale>, classes: string) =>
    scale.current('background-color', classes, null);

  it('takes a reset Tailwind colour for no colour, and the static ones and the theme’s own for colours', () => {
    const scale = tailwindScale({ version: 4, colors: ['brand'], paletteRead: true, removed: ['color-*'] });
    expect(bg(scale, 'bg-red-500')).toBeNull();
    expect(bg(scale, 'bg-white')).toBeNull();
    expect(bg(scale, 'bg-brand')).toBe('bg-brand');
    expect(bg(scale, 'bg-transparent')).toBe('bg-transparent');
    expect(scale.describe('background-color', 'transparent', null)).toBe('bg-transparent');
  });

  it('takes one reset family for no colour, but for a name the theme gives again', () => {
    const removed = ['color-red-*', 'color-lime-500'];
    const scale = tailwindScale({ version: 4, colors: ['red-900'], paletteRead: true, removed });
    expect(bg(scale, 'bg-red-500')).toBeNull();
    expect(bg(scale, 'bg-red-900')).toBe('bg-red-900');
    expect(bg(scale, 'bg-lime-500')).toBeNull();
    expect(bg(scale, 'bg-lime-400')).toBe('bg-lime-400');
  });

  it('asks the live page about a reset name when the palette isn’t whole, and takes it for no colour until then', () => {
    const theme = { version: 4 as const, removed: ['color-*'] };
    expect(bg(tailwindScale(theme), 'bg-red-500')).toBeNull();
    expect(colorGuesses(theme, 'bg-red-500').map((a) => a.cls)).toEqual(['bg-red-500']);
    expect(bg(tailwindScale(theme, new Map([['bg-red-500', true]])), 'bg-red-500')).toBe('bg-red-500');
  });

  it('offers no size, corner or breakpoint the theme reset, and keeps rounded-none and rounded-full', () => {
    const scale = tailwindScale({
      version: 4,
      text: { body: 15 },
      radius: { card: 9 },
      removed: ['text-*', 'radius-*', 'breakpoint-md'],
    });
    expect(scale.describe('font-size', '14px', null)).toBe('text-[14px]');
    expect(scale.describe('font-size', '15px', null)).toBe('text-body');
    expect(scale.describe('border-radius', '8px', null)).toBe('rounded-[8px]');
    expect(scale.describe('border-radius', '0px', null)).toBe('rounded-none');
    expect(scale.describe('border-radius', '9999px', null)).toBe('rounded-full');
    const from = (px: number) => ({ breakpoint: 'x', media: `(min-width: ${px}px)` });
    expect(scale.describe('padding-top', '8px', from(768))).toBe('min-[768px]:pt-2');
    expect(scale.describe('padding-top', '8px', from(1024))).toBe('lg:pt-2');
  });
});

describe('a Tailwind theme with no spacing unit', () => {
  const scale = tailwindScale({ version: 4, noSpacing: true, spacingNames: { gutter: 40 }, spacingTokens: ['gutter'] });

  it('offers no numbered step', () => {
    expect(scale.describe('padding-top', '16px', null)).toBe('pt-[16px]');
    expect(scale.describe('width', '16px', null)).toBe('w-[16px]');
    expect(scale.describe('line-height', '24px', null)).toBe('leading-[24px]');
    expect(scale.describe('padding-top', '40px', null)).toBe('pt-gutter');
    expect(scale.describe('padding-top', '1px', null)).toBe('pt-px');
    expect(scale.onScale('padding-top', '16px')).toBe(false);
  });

  it('steps through the named steps only', () => {
    expect(scale.step('padding-top', 1, 1)).toBe(40);
    expect(scale.step('width', 1, 1)).toBe(40);
  });
});
