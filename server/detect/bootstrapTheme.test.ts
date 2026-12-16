import { describe, expect, it } from 'vitest';
import { readBootstrap, readBootstrapTheme } from './bootstrapTheme.ts';

describe('readBootstrapTheme', () => {
  it('reads $spacer in rem or px into the spacers', () => {
    expect(readBootstrapTheme('$spacer: 1.25rem;').theme.spacers).toEqual([0, 5, 10, 20, 30, 60]);
    expect(readBootstrapTheme('$spacer: 20px !default;').theme.spacers).toEqual([0, 5, 10, 20, 30, 60]);
    expect(readBootstrapTheme('$spacer: .5rem').theme.spacers).toEqual([0, 2, 4, 8, 12, 24]);
  });

  it('adds the steps a merged $spacers has, worked out from $spacer', () => {
    const added = '$spacer: 1.25rem;\n$spacers: map-merge(\n  $spacers,\n  (6: $spacer * 4)\n);';
    expect(readBootstrapTheme(added)).toEqual({
      theme: { spacers: [0, 5, 10, 20, 30, 60, 80] },
      set: ['$spacer', '$spacers'],
      unread: [],
    });
  });

  it('changes a step a merged $spacers overrides, and reads the map-merge written with the module', () => {
    const sass = '@use "sass:map";\n$spacers: map.merge($spacers, (3: 1.5rem, 6: 5rem));';
    expect(readBootstrapTheme(sass).theme.spacers).toEqual([0, 4, 8, 24, 24, 48, 80]);
  });

  it('reads a $spacers written out, over several lines', () => {
    const sass = '$spacers: (\n  0: 0,\n  1: 2px,\n  2: .5rem, // eight\n  3: 1rem * 1.5,\n);';
    expect(readBootstrapTheme(sass)).toEqual({ theme: { spacers: [0, 2, 8, 24] }, set: ['$spacers'], unread: [] });
  });

  it('leaves $spacers at the default when its keys are not a run from 0, or an entry is not a plain length', () => {
    expect(readBootstrapTheme('$spacers: (1: 4px, 2: 8px);')).toEqual({ theme: {}, set: [], unread: ['$spacers'] });
    expect(readBootstrapTheme('$spacers: (0: 0, 1: 1vw);').unread).toEqual(['$spacers']);
    expect(readBootstrapTheme('$spacers: map-merge($spacers, $more);').unread).toEqual(['$spacers']);
  });

  it('works out simple arithmetic on a variable it has read', () => {
    expect(readBootstrapTheme('$base: 8px;\n$spacer: $base * 3;').theme.spacers).toEqual([0, 6, 12, 24, 36, 72]);
    expect(readBootstrapTheme('$spacer: (1rem + .25rem) * 2;').theme.spacers).toEqual([0, 10, 20, 40, 60, 120]);
    expect(readBootstrapTheme('$spacer: math.div(2rem, 2);').theme.spacers).toEqual([0, 4, 8, 16, 24, 48]);
    expect(readBootstrapTheme('$spacer: 24px / 2;').theme.spacers).toEqual([0, 3, 6, 12, 18, 36]);
  });

  it('reads theme colours, a variable naming another colour resolved', () => {
    const sass =
      '$purple: #7B2CBF;\n$primary: $purple;\n$danger: #c00;\n$success : #198754 !default;\n$info: lighten($x, 5%);';
    expect(readBootstrapTheme(sass).theme.colors).toEqual({
      primary: '#7b2cbf',
      danger: '#cc0000',
      success: '#198754',
    });
  });

  it("resolves a colour named after Bootstrap's own palette, and what is built on one the project changed", () => {
    expect(readBootstrapTheme('$primary: $indigo;').theme.colors).toEqual({ primary: '#6610f2' });
    expect(readBootstrapTheme('$gray-600: #556677;').theme.colors).toEqual({ secondary: '#556677' });
  });

  it('adds the custom colours a merged $theme-colors has, by name', () => {
    const sass =
      '$brand: #7b2cbf;\n$custom-colors: (\n  "brand": $brand,\n  accent: #FF6600\n);\n$theme-colors: map-merge($theme-colors, $custom-colors);';
    expect(readBootstrapTheme(sass)).toEqual({
      theme: { colors: { brand: '#7b2cbf', accent: '#ff6600' } },
      set: ['$theme-colors'],
      unread: [],
    });
    const inline = '$theme-colors: map-merge(("brand": #123456), $theme-colors);';
    expect(readBootstrapTheme(inline).theme.colors).toEqual({ brand: '#123456' });
  });

  it('lets $theme-colors override a colour, and names what it cannot read', () => {
    const over = readBootstrapTheme('$theme-colors: map-merge($theme-colors, ("primary": #112233));');
    expect(over.theme.colors).toEqual({ primary: '#112233' });
    const bad = readBootstrapTheme('$theme-colors: map-merge($theme-colors, ("brand": darken(#00f, 5%)));');
    expect(bad).toEqual({ theme: {}, set: [], unread: ['$theme-colors'] });
    expect(readBootstrapTheme('$theme-colors: (primary: red);').unread).toEqual(['$theme-colors']);
  });

  it('reads the corners from $border-radius and its sizes', () => {
    const sass = '$border-radius: .5rem;\n$border-radius-lg: $border-radius * 2;\n$border-radius-pill: 100rem;';
    expect(readBootstrapTheme(sass)).toEqual({
      theme: { radii: { base: 8, lg: 16, pill: 1600 } },
      set: ['$border-radius', '$border-radius-lg', '$border-radius-pill'],
      unread: [],
    });
    expect(readBootstrapTheme('$border-radius-sm: 0;\n$border-radius-xl: 20px;').theme.radii).toEqual({
      sm: 0,
      xl: 20,
    });
    expect(readBootstrapTheme('$border-radius-xxl: 3rem !default;').theme.radii).toEqual({ xxl: 48 });
  });

  it('leaves a corner at the default when it is computed', () => {
    expect(readBootstrapTheme('$border-radius: 1vw;\n$border-radius-sm: 2px;')).toEqual({
      theme: { radii: { sm: 2 } },
      set: ['$border-radius-sm'],
      unread: ['$border-radius'],
    });
  });

  it('reads the type sizes from $font-size-base, the heading sizes and $font-sizes', () => {
    expect(readBootstrapTheme('$font-size-base: 1.125rem;').theme.fontSizes).toEqual([45, 36, 31.5, 27, 22.5, 18]);
    expect(readBootstrapTheme('$h1-font-size: 3rem;').theme.fontSizes).toEqual([48, 32, 28, 24, 20, 16]);
    expect(readBootstrapTheme('$font-sizes: map-merge($font-sizes, (1: 4rem, 6: .875rem));').theme.fontSizes).toEqual([
      64, 32, 28, 24, 20, 14,
    ]);
    expect(readBootstrapTheme('$font-size-base: 18px;\n$h6-font-size: $font-size-base * .9;').theme.fontSizes).toEqual([
      45, 36, 31.5, 27, 22.5, 16.2,
    ]);
  });

  it('keeps the default size for a step it cannot read and names the variable', () => {
    const sass = '$h2-font-size: calc(1rem + 1vw);\n$h3-font-size: 2rem;';
    expect(readBootstrapTheme(sass)).toEqual({
      theme: { fontSizes: [40, 32, 32, 24, 20, 16] },
      set: ['$h2-font-size', '$h3-font-size'],
      unread: ['$h2-font-size'],
    });
    expect(readBootstrapTheme('$font-size-base: $unknown * 2;').unread).toEqual(['$font-size-base']);
  });

  it('knows nothing of a project that sets none of them', () => {
    expect(readBootstrapTheme('@import "bootstrap/scss/bootstrap";\n.a { color: red }')).toEqual({
      theme: {},
      set: [],
      unread: [],
    });
  });

  it('says what it could not read instead of guessing', () => {
    const sass = '$spacer: calc(1rem + 1vw);\n$primary: darken(#00f, 5%);\n$border-radius: $nothing;';
    expect(readBootstrapTheme(sass)).toEqual({ theme: {}, set: [], unread: ['$spacer', '$border-radius', '$primary'] });
  });

  it('does not run forever on a variable that names itself', () => {
    expect(readBootstrapTheme('$spacer: $spacer * 2;').unread).toEqual(['$spacer']);
    expect(readBootstrapTheme('$a: $b;\n$b: $a;\n$primary: $a;').theme).toEqual({});
  });

  it('takes the last setting of a variable, and ignores commented ones', () => {
    const sass = '// $spacer: 9rem;\n/* $primary: #123456; */\n$spacer: 1rem;\n$spacer: 2rem;';
    expect(readBootstrapTheme(sass).theme).toEqual({ spacers: [0, 8, 16, 32, 48, 96] });
  });

  it('reads what @use configures the module with', () => {
    const sass =
      '@use "bootstrap/scss/bootstrap" with (\n  $primary: #7b2cbf,\n  $spacer: 1.25rem,\n  $info: rgb(1, 2, 3)\n);';
    expect(readBootstrapTheme(sass)).toEqual({
      theme: { spacers: [0, 5, 10, 20, 30, 60], colors: { primary: '#7b2cbf' } },
      set: ['$spacer', '$primary'],
      unread: ['$info'],
    });
    expect(readBootstrapTheme('@use "bootstrap" with ($primary: #00f);').theme.colors).toEqual({ primary: '#0000ff' });
  });

  it('reads a corner and a type size configured with the module', () => {
    const sass = '@use "bootstrap" with ($border-radius: 0, $font-size-base: 1.1rem);\n.a { b: c }';
    expect(readBootstrapTheme(sass).theme).toEqual({
      radii: { base: 0 },
      fontSizes: [44, 35.2, 30.8, 26.4, 22, 17.6],
    });
  });

  it('reads the indented syntax, which has no semicolons', () => {
    expect(readBootstrapTheme('$spacer: 1.25rem\n$primary: #7b2cbf').theme).toEqual({
      spacers: [0, 5, 10, 20, 30, 60],
      colors: { primary: '#7b2cbf' },
    });
  });
});

describe('readBootstrap: what the live page can be asked', () => {
  it('names the variables it could not read, and only those', () => {
    expect(readBootstrap('$spacer: $base * 2;').ask).toEqual({ spacers: true });
    expect(readBootstrap('$spacers: (0: 0, 1: 1vw);').ask).toEqual({ spacers: true });
    expect(readBootstrap('$spacer: 1rem;').ask).toEqual({});
    expect(readBootstrap('').ask).toEqual({});
  });

  it('names the fs numbers whose size is not a plain length', () => {
    const sass = '$font-sizes: (1: 3rem, 2: calc(1rem + 1vw), 4: $nowhere);';
    expect(readBootstrap(sass).ask).toEqual({ fontSizes: [2, 4] });
    expect(readBootstrap('$h1-font-size: calc(2rem + 1vw);').ask).toEqual({ fontSizes: [1] });
  });

  it('names the corners and theme colours it could not read', () => {
    expect(readBootstrap('$border-radius: foo(1);\n$border-radius-lg: .5rem;').ask).toEqual({ radii: ['base'] });
    expect(readBootstrap('$primary: darken(#0d6efd, 5%);').ask).toEqual({ colors: ['primary'] });
    expect(
      readBootstrap('$brand: mix(red, blue);\n$theme-colors: map-merge($theme-colors, (brand: $brand));').ask,
    ).toEqual({
      colors: ['brand'],
    });
  });

  it('is the same reading readBootstrapTheme gives, with the ask beside it', () => {
    const sass = '$spacer: $x;\n$primary: #123456;';
    const { ask, ...read } = readBootstrap(sass);
    expect(ask).toEqual({ spacers: true });
    expect(read).toEqual(readBootstrapTheme(sass));
  });
});
