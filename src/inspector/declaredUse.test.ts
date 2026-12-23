// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { type DeclaredEnv, declaredUse } from './declaredUse.ts';
import type { Matched } from './matchingStyles.ts';

const block = (
  declarations: Record<string, string>,
  weight: [number, number, number] = [0, 1, 0],
  more: Partial<Matched> = {},
): Matched => ({
  style: {
    getPropertyValue: (p: string) => declarations[p] ?? '',
    getPropertyPriority: () => '',
  } as unknown as CSSStyleDeclaration,
  weight,
  layer: [],
  ...more,
});

const read = (found: Matched[], complete = true, takes: DeclaredEnv['takes'] = () => true) =>
  declaredUse(document.createElement('div'), { matched: () => ({ found, complete }), takes });

describe('declaredUse', () => {
  it('names the token of the winning declaration, a shorthand’s side included', () => {
    const used = read([block({ color: 'var(--brand)', padding: 'var(--a) var(--b)' })]);
    expect(used).toMatchObject({ color: '--brand', 'padding-top': '--a', 'padding-left': '--b' });
  });

  it('names nothing where a plain value wins, by weight or by coming later', () => {
    expect(read([block({ color: 'var(--brand)' }), block({ color: 'red' })]).color).toBeUndefined();
    expect(read([block({ color: 'red' }, [0, 2, 0]), block({ color: 'var(--brand)' })]).color).toBeUndefined();
  });

  it('names nothing where a logical or other longhand wins', () => {
    const used = read([block({ 'padding-top': 'var(--a)' }), block({ 'padding-block-start': '4px' })]);
    expect(used['padding-top']).toBeUndefined();
  });

  it('names nothing where a rule it can’t evaluate sets the property, or the walk is incomplete', () => {
    const token = block({ color: 'var(--brand)' });
    expect(read([token, block({ color: 'red' }, [0, 0, 1], { unsure: true })]).color).toBeUndefined();
    expect(read([token], false).color).toBeUndefined();
  });

  it('names nothing for a token the element has no fitting value for', () => {
    expect(read([block({ color: 'var(--gone)' })], true, () => false).color).toBeUndefined();
  });
});
