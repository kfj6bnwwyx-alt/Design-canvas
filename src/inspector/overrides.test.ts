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

  it('leaves what the page wrote over it since: a hot update that sets the inline style, or takes it off', () => {
    const o = new Overrides();
    const set = make();
    o.set(set, 'font-size', '20px');
    set.style.fontSize = '20px';
    expect(o.pageStyle(set)).toBe('font-size: 20px;');
    o.reset(set);
    expect(set.style.getPropertyValue('font-size')).toBe('20px');
    expect(set.style.getPropertyPriority('font-size')).toBe('');

    const taken = make('gap: 4px');
    o.set(taken, 'gap', '8px');
    taken.style.removeProperty('gap');
    o.reset(taken);
    expect(taken.style.getPropertyValue('gap')).toBe('');
  });

  it('goes back to what the page wrote when it is put over it again', () => {
    const o = new Overrides();
    const el = make('margin-top: 3px');
    o.set(el, 'margin-top', '5px');
    el.style.marginTop = '4px';
    o.set(el, 'margin-top', '9px');
    expect(el.style.getPropertyValue('margin-top')).toBe('9px');
    o.set(el, 'margin-top', null);
    expect(el.style.getPropertyValue('margin-top')).toBe('4px');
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

describe('shorthand previews', () => {
  it('puts back a side the page set itself when a whole-border preview comes off', () => {
    const el = document.createElement('div');
    el.setAttribute('style', 'border-left-width: 3px; row-gap: 4px');
    const overrides = new Overrides();
    overrides.set(el, 'border-width', '2px');
    overrides.set(el, 'gap', '8px');
    expect(el.style.getPropertyValue('border-left-width')).toBe('2px');
    expect(overrides.pageStyle(el)).toContain('border-left-width: 3px');
    overrides.reset(el);
    expect(el.style.getPropertyValue('border-left-width')).toBe('3px');
    expect(el.style.getPropertyValue('border-top-width')).toBe('');
    expect(el.style.getPropertyValue('row-gap')).toBe('4px');
  });
});

it('gives back a corner the page had set itself when a radius preview is taken off', () => {
  const o = new Overrides();
  const el = make('border-top-left-radius: 3px');
  o.set(el, 'border-radius', '20px');
  o.reset(el);
  expect(el.style.getPropertyValue('border-top-left-radius')).toBe('3px');
  expect(el.style.getPropertyValue('border-top-right-radius')).toBe('');
});

describe('a preview on an element with a transition', () => {
  /** An element whose animations are `before`, and `after` once its style has been written. */
  function animating(before: object[], after: object[]) {
    const el = make('color: red');
    el.getAnimations = (() => (el.style.color === 'red' ? before : after)) as unknown as Element['getAnimations'];
    return el;
  }
  const transition = () => ({ transitionProperty: 'color', cancel: vi.fn() });

  it('ends the transition its write starts, so what is measured next is the value itself', () => {
    const [running, started, keyframes] = [transition(), transition(), { cancel: vi.fn() }];
    const el = animating([running], [running, started, keyframes]);
    new Overrides().set(el, 'color', 'blue');
    expect(started.cancel).toHaveBeenCalledOnce();
    // What the page had going, and an animation that is no transition, are left alone.
    expect(running.cancel).not.toHaveBeenCalled();
    expect(keyframes.cancel).not.toHaveBeenCalled();
  });

  it('ends one a child starts by taking the colour from the element', () => {
    const childs = transition();
    const el = make('color: red');
    el.getAnimations = ((o?: { subtree?: boolean }) =>
      o?.subtree && el.style.color !== 'red' ? [childs] : []) as unknown as Element['getAnimations'];
    new Overrides().set(el, 'color', 'blue');
    expect(childs.cancel).toHaveBeenCalledOnce();
  });

  it('ends the one that taking the preview off starts too', () => {
    const back = transition();
    const el = make('color: red');
    const o = new Overrides();
    o.set(el, 'color', 'blue');
    el.getAnimations = (() => (el.style.color === 'blue' ? [] : [back])) as unknown as Element['getAnimations'];
    o.reset(el);
    expect(back.cancel).toHaveBeenCalledOnce();
  });
});
