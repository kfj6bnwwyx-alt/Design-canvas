import { describe, expect, it } from 'vitest';
import { classify, essence } from './appTypes.ts';

describe('essence', () => {
  it('drops the parameters and the case', () => {
    expect(essence('Text/CSS; charset=utf-8')).toBe('text/css');
    expect(essence(null)).toBe('');
  });
});

describe('classify', () => {
  it('names the extension for the type, whatever the address said', () => {
    expect(classify('text/css; charset=utf-8', 'css')).toEqual({ kind: 'css', ext: 'css' });
    expect(classify('image/jpeg', 'image')).toEqual({ kind: 'image', ext: 'jpg' });
    expect(classify('font/woff2', 'asset')).toEqual({ kind: 'font', ext: 'woff2' });
  });

  it('refuses a page that stands in for a missing file, as a dev server’s fallback does', () => {
    expect(classify('text/html', 'css')).toHaveProperty('why');
    expect(classify('application/javascript', 'asset')).toHaveProperty('why');
    expect(classify(undefined, 'image')).toHaveProperty('why');
  });

  it('gives a page only the kind it asked for', () => {
    expect(classify('image/png', 'css')).toHaveProperty('why');
    expect(classify('text/css', 'asset')).toHaveProperty('why');
    expect(classify('font/woff2', 'image')).toHaveProperty('why');
  });

  it('lets an SVG into a stylesheet’s assets, where it is a background, and nowhere a page can open it', () => {
    expect(classify('image/svg+xml', 'asset')).toEqual({ kind: 'svg', ext: 'svg' });
    expect(classify('image/svg+xml', 'image')).toHaveProperty('why');
    expect(classify('image/svg+xml', 'css')).toHaveProperty('why');
  });
});
