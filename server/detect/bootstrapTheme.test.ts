import { describe, expect, it } from 'vitest';
import { readBootstrapTheme } from './bootstrapTheme.ts';

describe('readBootstrapTheme', () => {
  it('reads $spacer in rem or px into the six spacers', () => {
    expect(readBootstrapTheme('$spacer: 1.25rem;').theme.spacers).toEqual([0, 5, 10, 20, 30, 60]);
    expect(readBootstrapTheme('$spacer: 20px !default;').theme.spacers).toEqual([0, 5, 10, 20, 30, 60]);
    expect(readBootstrapTheme('$spacer: .5rem').theme.spacers).toEqual([0, 2, 4, 8, 12, 24]);
  });

  it('reads $spacer when $spacers is only added to, and not when it is replaced', () => {
    const added = '$spacer: 1.25rem;\n$spacers: map-merge(\n  $spacers,\n  (6: $spacer * 4)\n);';
    expect(readBootstrapTheme(added)).toEqual({ theme: { spacers: [0, 5, 10, 20, 30, 60] }, unread: [] });
    expect(readBootstrapTheme('$spacer: 1.25rem;\n$spacers: (\n  0: 0,\n);').unread).toEqual(['$spacer', '$spacers']);
  });

  it('reads the theme colours, a variable naming another colour resolved', () => {
    const sass =
      '$purple: #7B2CBF;\n$primary: $purple;\n$danger: #c00;\n$success : #198754 !default;\n$info: lighten($x, 5%);';
    expect(readBootstrapTheme(sass).theme.colors).toEqual({
      primary: '#7b2cbf',
      danger: '#cc0000',
      success: '#198754',
    });
  });

  it('knows nothing of a project that sets none of them', () => {
    expect(readBootstrapTheme('@import "bootstrap/scss/bootstrap";\n.a { color: red }')).toEqual({
      theme: {},
      unread: [],
    });
  });

  it('says what it could not read instead of guessing', () => {
    const sass = '$spacer: 1rem * 1.5;\n$spacers: (0: 0, 1: 3px);\n$primary: darken(#00f, 5%);';
    expect(readBootstrapTheme(sass)).toEqual({ theme: {}, unread: ['$spacer', '$spacers', '$primary'] });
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
      unread: ['$info'],
    });
    expect(readBootstrapTheme('@use "bootstrap" with ($primary: #00f);').theme.colors).toEqual({ primary: '#0000ff' });
  });

  it('reads the indented syntax, which has no semicolons', () => {
    expect(readBootstrapTheme('$spacer: 1.25rem\n$primary: #7b2cbf').theme).toEqual({
      spacers: [0, 5, 10, 20, 30, 60],
      colors: { primary: '#7b2cbf' },
    });
  });
});
