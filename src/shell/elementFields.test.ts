import { describe, expect, it } from 'vitest';
import { groupProps } from './elementFields.ts';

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

  it('steps on the framework’s scale', () => {
    expect(groupProps(input({})).step('gap')(4, 1)).toBe(5);
  });
});
