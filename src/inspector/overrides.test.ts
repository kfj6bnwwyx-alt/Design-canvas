// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Overrides } from './overrides.ts';

const make = (style = '') => {
  const el = document.createElement('div');
  if (style) el.setAttribute('style', style);
  document.body.append(el);
  return el;
};

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('Overrides', () => {
  it('sets an important inline style and restores the original on reset', () => {
    const o = new Overrides();
    const el = make('font-size: 10px');
    o.set(el, 'font-size', '20px');
    expect(el.style.getPropertyValue('font-size')).toBe('20px');
    expect(el.style.getPropertyPriority('font-size')).toBe('important');
    expect(o.props(el)).toEqual(['font-size']);
    o.reset(el);
    expect(el.style.getPropertyValue('font-size')).toBe('10px');
    expect(el.style.getPropertyPriority('font-size')).toBe('');
    expect(o.props(el)).toEqual([]);
  });

  it('keeps the first original when a prop is overridden again', () => {
    const o = new Overrides();
    const el = make('margin-top: 3px');
    o.set(el, 'margin-top', '5px');
    o.set(el, 'margin-top', '9px');
    o.set(el, 'margin-top', null);
    expect(el.style.getPropertyValue('margin-top')).toBe('3px');
    expect(o.props(el)).toEqual([]);
  });

  it('removes the style attribute it created, so the element is as it was', () => {
    const o = new Overrides();
    const el = make();
    o.set(el, 'gap', '4px');
    o.set(el, 'gap', null);
    expect(el.hasAttribute('style')).toBe(false);
  });

  it('keeps an original important priority', () => {
    const o = new Overrides();
    const el = make('padding-top: 1px !important');
    o.set(el, 'padding-top', '8px');
    o.reset(el);
    expect(el.style.getPropertyValue('padding-top')).toBe('1px');
    expect(el.style.getPropertyPriority('padding-top')).toBe('important');
  });

  it('ignores nodes that cannot carry a style', () => {
    const o = new Overrides();
    const text = document.createTextNode('x') as unknown as Element;
    expect(() => o.set(text, 'gap', '1px')).not.toThrow();
    expect(o.props(text)).toEqual([]);
  });

  it('lets a matching media-scoped value beat the all-widths one, and follows refresh()', () => {
    const matches = new Set<string>();
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: matches.has(q) }));
    const o = new Overrides();
    const el = make();
    o.set(el, 'font-size', '10px');
    o.set(el, 'font-size', '30px', '(max-width: 400px)');
    expect(el.style.getPropertyValue('font-size')).toBe('10px');
    matches.add('(max-width: 400px)');
    o.refresh();
    expect(el.style.getPropertyValue('font-size')).toBe('30px');
    matches.clear();
    o.refresh();
    expect(el.style.getPropertyValue('font-size')).toBe('10px');
    vi.unstubAllGlobals();
  });

  it('puts the original back when only a scoped value exists and its query does not match', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const o = new Overrides();
    const el = make('gap: 2px');
    o.set(el, 'gap', '9px', '(min-width: 1px)');
    expect(el.style.getPropertyValue('gap')).toBe('2px');
    expect(o.props(el)).toEqual(['gap']);
    vi.unstubAllGlobals();
  });

  it('reports the page style with the overrides taken out, without touching the element', () => {
    const o = new Overrides();
    const el = make('color: red; font-size: 10px');
    expect(o.pageStyle(el)).toBeUndefined();
    o.set(el, 'font-size', '20px');
    const before = el.getAttribute('style');
    expect(o.pageStyle(el)).toBe('color: red; font-size: 10px;');
    expect(el.getAttribute('style')).toBe(before);
  });

  it('resetAll restores every element', () => {
    const o = new Overrides();
    const a = make('gap: 1px');
    const b = make();
    o.set(a, 'gap', '5px');
    o.set(b, 'gap', '5px');
    o.resetAll();
    expect(a.style.getPropertyValue('gap')).toBe('1px');
    expect(b.hasAttribute('style')).toBe(false);
  });
});
