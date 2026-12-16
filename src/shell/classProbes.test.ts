import { describe, expect, it } from 'vitest';
import { MAX_PROBE } from '../shared/classProbe.ts';
import type { Heard } from './classAnswers.ts';
import { bootstrapAsks, colorNote, inBatches, learned, noteFor, withProbed } from './classProbes.ts';
import { bootstrapScaleFor } from './scaleBootstrap.ts';

const heard = (values: Record<string, string>, viewport = 1280): Heard => ({
  viewport,
  values: new Map(Object.entries(values)),
  nothing: [],
});

describe('bootstrapAsks', () => {
  it('asks only for what the Sass could not be read for, with the property to read', () => {
    expect(bootstrapAsks({ spacers: true, fontSizes: [2, 4], radii: ['base', 'pill'], colors: ['brand'] })).toEqual([
      ...[1, 2, 3, 4, 5].map((i) => ({ cls: `p-${i}`, prop: 'padding-top' })),
      { cls: 'fs-2', prop: 'font-size' },
      { cls: 'fs-4', prop: 'font-size' },
      { cls: 'rounded-2', prop: 'border-top-left-radius' },
      { cls: 'rounded-pill', prop: 'border-top-left-radius' },
      { cls: 'text-brand', prop: 'color' },
    ]);
    expect(bootstrapAsks({})).toEqual([]);
  });

  it('leaves out what is no class: a font size past 6, a name that is not a class name', () => {
    expect(bootstrapAsks({ fontSizes: [0, 7, 1.5, 3], colors: ['a b', 'x;y', 'ok-1'] }).map((a) => a.cls)).toEqual([
      'fs-3',
      'text-ok-1',
    ]);
  });

  it('asks about no more colours than a project can have in earnest', () => {
    const colors = Array.from({ length: 100 }, (_, i) => `c${i}`);
    expect(bootstrapAsks({ colors })).toHaveLength(24);
  });
});

describe('inBatches', () => {
  it('splits a long list so no question holds more than the cap', () => {
    const asks = Array.from({ length: MAX_PROBE * 2 + 3 }, (_, i) => ({ cls: `c${i}`, prop: 'color' as const }));
    expect(inBatches(asks).map((b) => b.length)).toEqual([MAX_PROBE, MAX_PROBE, 3]);
    expect(inBatches([])).toEqual([]);
  });
});

describe('learned', () => {
  it('takes the page’s spacers, with a default where it said nothing for a step', () => {
    const got = learned({ spacers: true }, heard({ 'p-1': '5px', 'p-2': '10px', 'p-4': '40px' }));
    expect(got.probed.spacers).toEqual([0, 5, 10, 16, 40, 48]);
    expect(got.found).toEqual(['p-1', 'p-2', 'p-4']);
    expect(got.missed).toEqual(['p-3', 'p-5']);
  });

  it('leaves the defaults when the page gave nothing', () => {
    const got = learned({ spacers: true, colors: ['brand'] }, heard({}));
    expect(got.probed).toEqual({});
    expect(got.missed).toEqual(['p-1', 'p-2', 'p-3', 'p-4', 'p-5', 'text-brand']);
  });

  it('takes the type sizes only from a window wide enough for the full size', () => {
    expect(learned({ fontSizes: [3] }, heard({ 'fs-3': '27px' })).probed.fontSizes).toEqual({ 3: 27 });
    const narrow = learned({ fontSizes: [3] }, heard({ 'fs-3': '24px' }, 800));
    expect(narrow.probed).toEqual({});
    expect(narrow.missed).toEqual(['fs-3']);
  });

  it('takes the corners and the colours, as px and as hex', () => {
    const got = learned(
      { radii: ['lg', 'pill'], colors: ['brand'] },
      heard({ 'rounded-3': '14px', 'rounded-pill': '800px', 'text-brand': 'rgb(123, 44, 191)' }),
    );
    expect(got.probed.radii).toEqual({ lg: 14, pill: 800 });
    expect(got.probed.colors).toEqual({ brand: '#7b2cbf' });
  });

  it('takes nothing for a class that was not asked, whatever the page says', () => {
    const got = learned({ colors: ['brand'] }, heard({ 'text-danger': 'rgb(1, 2, 3)', 'p-3': '99px' }));
    expect(got.probed).toEqual({});
  });
});

describe('withProbed', () => {
  it('fills what the Sass could not give, and never replaces what it did', () => {
    const theme = withProbed(
      { spacers: [0, 1, 2, 3, 4, 5], colors: { primary: '#111111' }, radii: { sm: 3 }, unread: { colors: ['brand'] } },
      {
        spacers: [0, 9, 9, 9, 9, 9],
        colors: { brand: '#7b2cbf', primary: '#222222' },
        radii: { sm: 99, lg: 14 },
        fontSizes: { 2: 30 },
      },
    );
    expect(theme.spacers).toEqual([0, 1, 2, 3, 4, 5]);
    expect(theme.colors).toEqual({ brand: '#7b2cbf', primary: '#111111' });
    expect(theme.radii).toEqual({ sm: 3, lg: 14 });
    expect(theme.fontSizes).toEqual([40, 30, 28, 24, 20, 16]);
  });

  it('is the theme as it was when nothing was learned', () => {
    expect(withProbed({ spacers: [0, 1] }, {})).toEqual({ spacers: [0, 1] });
    expect(withProbed(undefined, {})).toEqual({});
  });

  it('puts what the page said into the scale in place of Bootstrap’s default', () => {
    const scale = bootstrapScaleFor(
      withProbed({ unread: { spacers: true } }, { spacers: [0, 6, 12, 20, 28, 56], colors: { brand: '#7b2cbf' } }),
    );
    expect(scale.describe('padding-top', '20px', null)).toBe('pt-3');
    expect(scale.describe('padding-top', '16px', null)).toBe('16px');
    expect(scale.describe('color', '#7b2cbf', null)).toBe('text-brand');
  });
});

describe('noteFor', () => {
  it('says what came from the page and what it gave nothing for', () => {
    expect(noteFor(['p-1', 'text-brand'], ['p-2'])).toBe(
      "Bootstrap read from the live page, whose Sass couldn't be read: p-1, text-brand; the page gave nothing for p-2, which stay at Bootstrap's defaults.",
    );
    expect(noteFor([], [])).toBeNull();
  });
});

describe('colorNote', () => {
  it('says which names set a colour and which do not', () => {
    expect(
      colorNote(
        new Map([
          ['bg-sand', true],
          ['bg-noise', false],
          ['text-hero', false],
        ]),
      ),
    ).toBe(
      "Tailwind asked the live page about names no theme it read gives: bg-sand sets a colour; bg-noise, text-hero don't.",
    );
    expect(colorNote(new Map([['bg-noise', false]]))).toBe(
      "Tailwind asked the live page about names no theme it read gives: bg-noise doesn't.",
    );
    expect(colorNote(new Map())).toBeNull();
  });
});
