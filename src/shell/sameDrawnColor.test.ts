import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sameDrawnColor } from './sameDrawnColor.ts';

/** Tailwind 4.3.5's own colours, each as it writes it and as Chrome paints it on an sRGB screen. */
const PALETTE: Record<string, [string, string]> = JSON.parse(readFileSync('fixtures/tailwind4-palette.json', 'utf8'));
const red = 'oklch(0.577 0.245 27.325)';
const green = 'oklch(0.627 0.194 149.214)';
const halfRed = 'oklab(0.577 0.217657 0.112464 / 0.5)';
const slate = 'oklch(0.984 0.003 247.858)';

describe('sameDrawnColor', () => {
  it.each([
    // A hex or rgb() can't say a colour outside sRGB: it is alike where it is what an sRGB screen shows of it.
    [red, '#e7000b', 'stronger'],
    [green, 'rgb(0, 166, 62)', 'stronger'],
    [halfRed, 'rgba(231, 0, 11, 0.5)', 'stronger'],
    ['color(display-p3 1 0 0)', 'rgb(255, 0, 0)', 'stronger'],
    [halfRed, 'rgba(231, 0, 11, 0.6)', false],
    [red, '#dc2626', false],
    [red, '#e9000b', false],
    // Two that both can are compared as they are.
    ['oklch(0.7 0.3 150)', 'oklch(0.7 0.35 150)', false],
    ['color(display-p3 1 0 0)', 'color(srgb 1 0 0)', false],
    ['color(display-p3 1 0 0)', 'color(srgb 1.0931 -0.2267 -0.1501)', true],
    // Two greys of a palette, in one notation, and across two.
    ['#f8fafc', '#fafafa', false],
    [slate, '#fafafa', false],
    [slate, 'oklch(0.985 0 0)', false],
    [slate, '#f9fafb', false],
    [slate, '#f8fafc', true],
  ])('%s and %s: %s', (a, b, alike) => {
    expect(sameDrawnColor(a, b)).toBe(alike);
    expect(sameDrawnColor(b, a)).toBe(alike);
  });

  it('takes every colour of Tailwind’s palette for the hex it is painted as, and for no other’s', () => {
    const all = Object.entries(PALETTE);
    expect(all).toHaveLength(286);
    expect(all.filter(([, [color, hex]]) => !sameDrawnColor(color, hex))).toEqual([]);
    const taken = all.flatMap(([name, [color, own]]) =>
      all.filter(([, [, hex]]) => hex !== own && sameDrawnColor(color, hex)).map(([other]) => `${name} ${other}`),
    );
    expect(taken).toEqual([]);
  });
});
