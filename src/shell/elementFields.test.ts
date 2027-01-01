import { describe, expect, it, vi } from 'vitest';
import { type ElementEdits as Edits, elementInput, groupProps } from './elementFields.ts';

type Input = Parameters<typeof groupProps>[0];

const input = (over: Partial<Input>): Input => ({
  el: { classes: 'p-2', styles: {} } as Input['el'],
  scale: { step: (_prop: string, v: number, s: number) => v + s } as unknown as Input['scale'],
  changed: new Set(),
  offScale: new Set(),
  replaced: new Map(),
  tokens: { colors: [], sizes: [], opacities: [] },
  onChange: () => {},
  ...over,
});

describe('groupProps', () => {
  it('warns of a replaced token before an off-scale value', () => {
    const offScale = new Set(['color', 'gap']);
    const group = groupProps(input({ offScale, replaced: new Map([['color', '--brand']]) }));
    expect(group.warn('color')).toContain('--brand');
    expect(group.warn('gap')).toMatch(/^Off the scale/);
    expect(group.warn('width')).toBeUndefined();
  });

  it('warns a changed radius of the width query that sets it, beside what else it says', () => {
    const media = { radiusMedia: '(min-width: 900px)', replaced: new Map([['border-radius', '--r']]) };
    const group = groupProps(input({ ...media, changed: new Set(['border-radius']) }));
    expect(group.warn('border-radius')).toContain('--r');
    expect(group.warn('border-radius')).toContain('@media (min-width: 900px)');
    expect(groupProps(input(media)).warn('border-radius')).not.toContain('@media');
  });

  it('steps on the framework’s scale', () => {
    expect(groupProps(input({})).step('gap')(4, 1)).toBe(5);
  });
});

describe('elementInput', () => {
  const edits = () => {
    const change = vi.fn();
    const names = (name: string) => () => new Set([name]);
    return {
      change,
      changing: vi.fn(),
      scale: input({}).scale,
      scope: { device: 'Laptop' } as unknown as Edits['scope'],
      changedProps: names('gap'),
      offScaleProps: names('width'),
      replacedProps: () => new Map([['color', '--brand']]),
      overriddenProps: () => new Map([['height', 'xl:h-4']]),
    } satisfies Edits;
  };
  const sel = { kind: 'element', frameId: 'f', el: input({}).el } as const;

  it('gives the element’s marks at the scope the panel has', () => {
    const given = elementInput(sel, edits(), input({}).tokens);
    expect(given.el).toBe(sel.el);
    expect([...given.changed]).toEqual(['gap']);
    expect([...given.offScale]).toEqual(['width']);
    expect(given.replaced.get('color')).toBe('--brand');
    expect(given.overridden?.get('height')).toBe('xl:h-4');
  });

  it('gives the radius’s width query only for plain CSS at all widths', () => {
    const picked = { ...sel, el: { ...sel.el, radiusMedia: '(min-width: 900px)' } };
    const plain = { ...edits(), scale: { css: 'none' } as Edits['scale'] };
    const given = (e: Edits) => elementInput(picked, e, input({}).tokens).radiusMedia;
    expect(given({ ...plain, scope: null })).toBe('(min-width: 900px)');
    expect(given(plain)).toBeUndefined();
    expect(given({ ...plain, scope: null, scale: { css: 'tailwind' } as Edits['scale'] })).toBeUndefined();
  });

  it('changes through the edits, at that scope', () => {
    const e = edits();
    elementInput(sel, e, input({}).tokens).onChange('gap', '4px');
    expect(e.change).toHaveBeenCalledWith(sel, 'gap', '4px', e.scope);
  });

  it('says first what it is a change of: the element, the screen, the width and the property or its part', () => {
    const e = edits();
    const given = elementInput(sel, e, input({}).tokens);
    given.onChange('gap', '4px');
    given.onChange('border-radius', '4px', 'top-left');
    const [gap, corner] = e.changing.mock.calls.map(([subject]) => subject);
    expect(e.changing.mock.invocationCallOrder[0]).toBeLessThan(e.change.mock.invocationCallOrder[0]);
    expect(gap).toContain('gap');
    expect(corner).toContain('border-radius top-left');
    expect(corner).not.toBe(gap);
  });

  it('changes nothing for what was picked on a snapshot', () => {
    const e = edits();
    elementInput({ ...sel, snapshot: true }, e, input({}).tokens).onChange('gap', '4px');
    expect(e.change).not.toHaveBeenCalled();
  });
});
