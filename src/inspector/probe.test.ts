import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { measureStyles } from './measure.ts';
import { resolveValue, valueHolds } from './probe.ts';

/**
 * A stand-in for a browser's cascade: a real run is in e2e/edits.spec.ts. `base`
 * is the computed style, `compute` what a value comes to, and props in `locked`
 * ignore animations, as an `!important` rule does.
 */
function fakeElement(opts: {
  base: Record<string, string>;
  compute?: (prop: string, value: string) => string;
  locked?: string[];
  /** The parent's computed style, for what depends on it. */
  parentBase?: Record<string, string>;
}) {
  const playing: { prop: string; value: string }[] = [];
  const kebab = (prop: string) => prop.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const computeOf = opts.compute ?? ((_p: string, v: string) => v);
  const read = (prop: string) => {
    const on = playing.find((p) => p.prop === prop);
    return on && !opts.locked?.includes(prop) ? computeOf(prop, on.value) : (opts.base[prop] ?? '');
  };
  // A box with no size: what a percent refers to is compared with a browser's in e2e/importantPercent.spec.ts.
  const parent = { getBoundingClientRect: () => ({ width: 0, height: 0 }) };
  vi.stubGlobal('getComputedStyle', (target: unknown) => ({
    getPropertyValue: target === parent ? (prop: string) => opts.parentBase?.[prop] ?? '' : read,
    get rowGap() {
      return read('row-gap') || read('gap');
    },
    get columnGap() {
      return read('column-gap') || read('gap');
    },
  }));
  const el = {
    parentElement: parent,
    getAttribute: vi.fn(),
    setAttribute: vi.fn(),
    animate: vi.fn((keyframes: Record<string, string[]>) => {
      const [[prop, values]] = Object.entries(keyframes);
      const entry = { prop: kebab(prop), value: values[0] };
      playing.push(entry);
      return { cancel: () => playing.splice(playing.indexOf(entry), 1) };
    }),
  };
  return { el: el as unknown as Element, fake: el, playing };
}

const rem = (_prop: string, value: string) => (value === '1rem' ? '16px' : value);

describe('resolveValue', () => {
  beforeEach(() => {
    // Only what these cases need of CSS's grammar: numbers and px don't parse as colours.
    vi.stubGlobal('CSS', {
      supports: (prop: string, value: string) => {
        if (value === 'banana') return false;
        if (prop === 'outline-offset') return /\d(px|rem|em)$/.test(value);
        const colourProp = /color/.test(prop);
        const colourValue = /^(rgb|#|red$|currentcolor)/.test(value);
        return colourProp ? colourValue : !colourValue;
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('reads what a value comes to on the element', () => {
    const { el } = fakeElement({ base: { 'padding-top': '12px' }, compute: rem });
    expect(resolveValue(el, 'padding-top', '1rem')).toEqual({ computed: '16px' });
  });

  it('resolves a colour name and percent the same way', () => {
    const named = fakeElement({ base: { color: 'rgb(0, 0, 0)' }, compute: () => 'rgb(255, 0, 0)' });
    expect(resolveValue(named.el, 'color', 'red')).toEqual({ computed: 'rgb(255, 0, 0)' });
    const percent = fakeElement({ base: { width: '100px' }, compute: () => '600px' });
    expect(resolveValue(percent.el, 'width', '50%')).toEqual({ computed: '600px' });
  });

  it('accepts a value that already matches, once it knows the property can move', () => {
    const { el } = fakeElement({ base: { 'padding-top': '16px' }, compute: rem });
    expect(resolveValue(el, 'padding-top', '1rem')).toEqual({ computed: '16px' });
  });

  it('never leaves an animation behind, and never touches an attribute', () => {
    const { el, fake, playing } = fakeElement({ base: { 'padding-top': '16px' }, compute: rem });
    resolveValue(el, 'padding-top', '1rem');
    expect(fake.animate).toHaveBeenCalled();
    expect(playing).toEqual([]);
    expect(fake.setAttribute).not.toHaveBeenCalled();
  });

  it("doesn't take an !important rule's value for the answer", () => {
    const { el } = fakeElement({ base: { 'line-height': '20px' }, locked: ['line-height'] });
    expect(resolveValue(el, 'line-height', '1.5')).toEqual({ unresolved: 'an !important rule holds this property' });
  });

  it('uses a property nothing holds for a length or colour under an !important rule', () => {
    const { el } = fakeElement({
      base: { 'padding-top': '16px', 'outline-offset': '0px' },
      compute: rem,
      locked: ['padding-top'],
    });
    expect(resolveValue(el, 'padding-top', '1rem')).toEqual({ computed: '16px' });
  });

  it('works out a line height under an !important rule from the element’s own font size', () => {
    const { el } = fakeElement({ base: { 'line-height': '20px', 'font-size': '14px' }, locked: ['line-height'] });
    expect(resolveValue(el, 'line-height', '1.5')).toEqual({ computed: '21px' });
    expect(resolveValue(el, 'line-height', '150%')).toEqual({ computed: '21px' });
    expect(resolveValue(el, 'line-height', '1.234')).toEqual({ computed: '17.276px' });
  });

  it('works out a font size in a percent or em under an !important rule from the parent’s', () => {
    const { el } = fakeElement({
      base: { 'font-size': '14px' },
      locked: ['font-size'],
      parentBase: { 'font-size': '20px' },
    });
    expect(resolveValue(el, 'font-size', '120%')).toEqual({ computed: '24px' });
    expect(resolveValue(el, 'font-size', '0.5em')).toEqual({ computed: '10px' });
  });

  it("won't guess at a percent under an !important rule", () => {
    const { el } = fakeElement({ base: { width: '600px' }, locked: ['width'] });
    expect(resolveValue(el, 'width', '50%')).toEqual({ unresolved: 'an !important rule holds this property' });
  });

  it('says when a value is not valid CSS', () => {
    const { el, fake } = fakeElement({ base: { width: '600px' } });
    expect(resolveValue(el, 'width', 'banana')).toEqual({ unresolved: "the browser doesn't read it as a width" });
    expect(fake.animate).not.toHaveBeenCalled();
  });

  it('measures a shorthand the way a snapshot does', () => {
    const { el } = fakeElement({ base: { gap: '8px' }, compute: rem });
    expect(measureStyles(el, { gap: '1rem' })).toEqual({
      styles: { gap: '8px' },
      wanted: { gap: { computed: '16px' } },
    });
  });

  it("reports a page's patched animate as no answer", () => {
    const { el, fake } = fakeElement({ base: { width: '600px' } });
    fake.animate.mockImplementation(() => {
      throw new Error('patched');
    });
    expect(measureStyles(el, { width: '50%' }).wanted.width).toEqual({ unresolved: 'trying it failed: patched' });
  });
});

describe('valueHolds', () => {
  beforeEach(() => {
    vi.stubGlobal('CSS', {
      supports: (prop: string, value: string) =>
        /color/.test(prop) ? /^(rgb|oklch|#|var)/.test(value) : !/^rgb/.test(value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  const tokens = (_prop: string, value: string) => (value === 'var(--surface)' ? 'rgb(10, 20, 30)' : value);

  it('is true for a var() that computes to what the property is now', () => {
    const { el } = fakeElement({ base: { 'background-color': 'rgb(10, 20, 30)' }, compute: tokens });
    expect(valueHolds(el, 'background-color', 'var(--surface)')).toBe(true);
  });

  it('is false for one that computes to something else', () => {
    const { el } = fakeElement({ base: { 'background-color': 'rgb(9, 9, 9)' }, compute: tokens });
    expect(valueHolds(el, 'background-color', 'var(--surface)')).toBe(false);
  });

  // Chrome animates a colour outside sRGB in OKLab, and reads it back that way while the animation holds it.
  const inOklab = (_prop: string, value: string) =>
    value === 'var(--clay)' || value === 'oklch(0.72 0.11 75)' ? 'oklab(0.72 0.0284701 0.106252)' : value;

  it('is true where the browser reads the same colour back in another notation under an animation', () => {
    const { el } = fakeElement({ base: { 'background-color': 'oklch(0.72 0.11 75)' }, compute: inOklab });
    expect(valueHolds(el, 'background-color', 'var(--clay)')).toBe(true);
  });

  it('is false for another colour read back that way', () => {
    const { el } = fakeElement({ base: { 'background-color': 'oklch(0.5 0.2 120)' }, compute: inOklab });
    expect(valueHolds(el, 'background-color', 'var(--clay)')).toBe(false);
  });

  it('is false where an !important rule holds the property, since anything would seem to hold', () => {
    const { el } = fakeElement({
      base: { 'background-color': 'rgb(10, 20, 30)' },
      compute: tokens,
      locked: ['background-color'],
    });
    expect(valueHolds(el, 'background-color', 'var(--surface)')).toBe(false);
  });

  it('works out what the property holds reads as once, however many names are tried', () => {
    const { el, fake } = fakeElement({ base: { 'background-color': 'rgb(9, 9, 9)' }, compute: tokens });
    for (const name of ['a', 'b', 'c']) valueHolds(el, 'background-color', `var(--${name})`);
    // Each name once, and what is held once for them all.
    expect(fake.animate).toHaveBeenCalledTimes(4);
  });

  it('never leaves an animation behind', () => {
    const { el, playing } = fakeElement({ base: { 'background-color': 'rgb(10, 20, 30)' }, compute: tokens });
    valueHolds(el, 'background-color', 'var(--surface)');
    expect(playing).toEqual([]);
  });
});

describe('a radius held by an !important rule', () => {
  beforeEach(() => {
    vi.stubGlobal('CSS', {
      supports: (prop: string, value: string) =>
        (prop === 'outline-offset' ? /^[\d.]+(px|rem|em)$/ : /px|rem|%/).test(value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());
  const locked = () => fakeElement({ base: { 'border-radius': '2px' }, compute: rem, locked: ['border-radius'] });

  it('resolves each corner through the stand-in', () => {
    expect(resolveValue(locked().el, 'border-radius', '1rem 0px 0px')).toEqual({ computed: '16px 0px 0px' });
  });

  it('leaves a percent corner unresolved', () => {
    expect(resolveValue(locked().el, 'border-radius', '50% 0px 0px')).toHaveProperty('unresolved');
  });
});
