import { describe, expect, it } from 'vitest';
import { scaleFor } from './scale.ts';
import { TAILWIND_4_SHADOWS } from './shadows.ts';
import { sameValue } from './verify.ts';

const project = (css: 'tailwind' | 'bootstrap' | 'none', extra: object = {}) =>
  scaleFor({ root: '.', framework: 'react', css, notes: [], ...extra });
const tw4 = project('tailwind', {
  tailwind: { version: 4, colors: ['brand'], shadows: { card: '0 0 0 1px red' } },
});
const tw3 = project('tailwind', { tailwind: { version: 3, shadows: { '': '0 1px 9px blue' } } });
const bs = project('bootstrap', { bootstrap: {} });
const plain = project('none');

const MD = 'rgba(0, 0, 0, 0.1) 0px 4px 6px -1px, rgba(0, 0, 0, 0.1) 0px 2px 4px -2px';
const RING = 'rgba(0, 0, 0, 0) 0px 0px 0px 0px';

describe('Tailwind 4 borders and shadows', () => {
  it('writes widths as `border-*`, any whole number on the scale', () => {
    const d = (v: string) => tw4.describe('border-width', v, null);
    expect([d('0px'), d('1px'), d('2px'), d('3px'), d('2.5px')]).toEqual([
      'border-0',
      'border',
      'border-2',
      'border-3',
      'border-[2.5px]',
    ]);
    expect(tw4.onScale('border-width', '2.5px')).toBe(false);
    expect(tw4.step('border-width', 2, 1)).toBe(4);
  });

  it('writes colours as `border-*`, keeping a theme name through an alpha change and a token by name', () => {
    expect(tw4.describe('border-color', 'rgba(31, 111, 235, 0.5)', null)).toBe('border-[#1f6feb]/50');
    expect(
      tw4.describe('border-color', 'rgba(31, 111, 235, 0.3)', null, {
        cls: 'border-brand/50',
        value: 'rgba(31, 111, 235, 0.5)',
      }),
    ).toBe('border-brand/30');
    expect(tw4.describe('border-color', 'var(--color-brand)', null)).toBe('border-brand');
    expect(tw4.describe('border-color', 'var(--line)', null)).toBe('border-(--line)');
    expect(tw4.describe('border-width', 'var(--hair)', null)).toBe('border-(length:--hair)');
    expect(tw3.describe('border-color', 'var(--line)', null)).toBe('border-[color:var(--line)]');
  });

  it('names the classes that set a border, one side’s among them, and tells width from colour', () => {
    const classes = 'border border-t-4 border-red-500 border-dashed md:border-2';
    expect(tw4.current('border-width', classes, null)).toBe('border border-t-4');
    expect(tw4.current('border-color', classes, null)).toBe('border-red-500');
    expect(tw4.current('border-style', classes, null)).toBe('border-dashed');
    expect(tw4.current('border-width', 'rounded p-2', null)).toBeNull();
    expect(tw4.inForce?.('border-width', classes, 800)).toBe('md:border-2');
  });

  it('names shadows of the theme, v4’s own and `none`, and writes any other as a value', () => {
    const d = (v: string) => tw4.describe('box-shadow', v, null);
    expect(d(`${RING}, ${MD}`)).toBe('shadow-md');
    expect(d(TAILWIND_4_SHADOWS.sm)).toBe('shadow-sm');
    expect(d('red 0px 0px 0px 1px')).toBe('shadow-card');
    expect(d('none')).toBe('shadow-none');
    expect(d('0px 4px 8px 0px rgba(0, 0, 0, 0.2)')).toBe('shadow-[0px_4px_8px_0px_rgba(0,0,0,0.2)]');
    expect(tw4.onScale('box-shadow', '1px 1px red')).toBe(false);
    expect(tw4.current('box-shadow', 'shadow-md shadow-red-500', null)).toBe('shadow-md');
    expect(tw4.current('box-shadow', 'shadow', null)).toBe('shadow');
    expect(tw4.describe('box-shadow', 'var(--shadow-card)', null)).toBe('shadow-card');
  });
});

describe('Tailwind 3 borders and shadows', () => {
  it('has only its five widths, and a config’s own `boxShadow` over the defaults', () => {
    expect(tw3.describe('border-width', '3px', null)).toBe('border-[3px]');
    expect(tw3.describe('border-width', '8px', null)).toBe('border-8');
    expect(tw3.describe('box-shadow', '0px 1px 9px 0px blue', null)).toBe('shadow');
    expect(tw3.describe('box-shadow', 'inset 0px 2px 4px 0px rgba(0, 0, 0, 0.05)', null)).toBe('shadow-inner');
  });
});

describe('Bootstrap borders and shadows', () => {
  it('draws a width with `border` beside it', () => {
    const d = (v: string) => bs.describe('border-width', v, null);
    expect([d('0px'), d('1px'), d('3px'), d('7px')]).toEqual(['border-0', 'border', 'border border-3', '7px']);
    expect(bs.onScale('border-width', '7px')).toBe(false);
    expect(bs.current('border-width', 'border border-3 border-primary', null)).toBe('border border-3');
    expect(bs.describe('border-style', 'solid', null)).toBe('border');
  });

  it('writes a theme colour as `border-*`, its alpha as `border-opacity-*`', () => {
    expect(bs.describe('border-color', 'rgb(13, 110, 253)', null)).toBe('border-primary');
    expect(bs.describe('border-color', 'rgba(13, 110, 253, 0.5)', null)).toBe('border-primary border-opacity-50');
    expect(bs.current('border-color', 'border border-success', null)).toBe('border-success');
    expect(bs.describe('border-color', 'rgb(1, 2, 3)', null)).toBe('rgb(1, 2, 3)');
  });

  it('names its three shadows', () => {
    const d = (v: string) => bs.describe('box-shadow', v, null);
    expect(d('rgba(0, 0, 0, 0.075) 0px 2px 4px 0px')).toBe('shadow-sm');
    expect(d('rgba(0, 0, 0, 0.15) 0px 8px 16px 0px')).toBe('shadow');
    expect(d('none')).toBe('shadow-none');
    expect(d('red 1px 1px 0px 0px')).toBe('red 1px 1px 0px 0px');
    expect(bs.current('box-shadow', 'card shadow-lg', null)).toBe('shadow-lg');
  });
});

describe('plain CSS borders and shadows', () => {
  it('sends the values', () => {
    expect(plain.describe('border-width', '2px', null)).toBe('2px');
    expect(plain.describe('box-shadow', 'red 1px 1px 0px 0px', null)).toBe('red 1px 1px 0px 0px');
    expect(plain.shadows).toBeUndefined();
  });
});

describe('verifying them', () => {
  it('reads a shadow by what it draws, and a border’s sides each', () => {
    expect(sameValue('box-shadow', '0px 4px 8px 0px rgba(0, 0, 0, 0.2)', 'rgba(0, 0, 0, 0.2) 0px 4px 8px')).toBe(true);
    expect(sameValue('box-shadow', '0px 4px 8px 0px red', 'rgb(255, 0, 0) 0px 5px 8px 0px')).toBe(false);
    expect(sameValue('border-width', '2px', '2px')).toBe(true);
    expect(sameValue('border-width', '2px', '2px 0px')).toBe(false);
    expect(sameValue('border-color', 'rgb(255, 0, 0)', 'rgb(255, 0, 0)')).toBe(true);
  });
});
