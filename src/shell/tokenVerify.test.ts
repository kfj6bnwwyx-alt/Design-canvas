import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import { ctx } from './editFixtures.ts';
import { recordToken } from './tokenEdits.ts';
import { sameTokenValue, tokenDifferences, tokenPlan, tokenWant } from './tokenVerify.ts';

describe('sameTokenValue', () => {
  it('takes the same text, whatever the case and spacing', () => {
    expect(sameTokenValue('4px  8px', '4px 8px')).toBe(true);
    expect(sameTokenValue('Sans-Serif', 'sans-serif')).toBe(true);
  });

  it('takes a colour in another notation', () => {
    expect(sameTokenValue('#ff0000', 'rgb(255, 0, 0)')).toBe(true);
    expect(sameTokenValue('#f00', 'rgb(255 0 0)')).toBe(true);
    expect(sameTokenValue('#ff0000', '#00ff00')).toBe(false);
  });

  it('takes a length in another notation: rem against px, a number against its decimal', () => {
    expect(sameTokenValue('1rem', '16px')).toBe(true);
    expect(sameTokenValue('1.5', '1.50')).toBe(true);
    expect(sameTokenValue('0', '0px')).toBe(true);
    expect(sameTokenValue('1rem', '18px')).toBe(false);
    expect(sameTokenValue('50%', '50%')).toBe(true);
    expect(sameTokenValue('50%', '5rem')).toBe(false);
  });

  it('takes each part of a list on its own', () => {
    expect(sameTokenValue('0.5rem 16px', '8px 1rem')).toBe(true);
    expect(sameTokenValue('1rem 2px', '16px')).toBe(false);
  });
});

describe('tokenDifferences', () => {
  const read = [{ name: '--brand', value: 'rgb(255, 0, 0)' }];

  it('finds nothing wrong when the screen has what was asked for', () => {
    expect(tokenDifferences('--brand', '#ff0000', read)).toEqual([]);
  });

  it('says what was wanted and what the screen has', () => {
    expect(tokenDifferences('--brand', '#00ff00', read)).toEqual(['--brand: wanted #00ff00, got rgb(255, 0, 0)']);
  });

  it('says so when the page no longer declares the token', () => {
    expect(tokenDifferences('--brand', '#00ff00', [])).toEqual(['--brand: not declared on the page']);
  });
});

describe('tokenPlan', () => {
  const frame = (id: string, variantOf?: string): FrameModel =>
    ({
      id,
      path: '/',
      device: 'Laptop',
      x: 0,
      y: 0,
      ...(variantOf && { variant: { name: 'V', of: variantOf } }),
    }) as FrameModel;

  const all = () => true;

  it('is every connected screen that declares it, variants included, since a token is the same everywhere', () => {
    expect(tokenPlan([frame('a'), frame('v', 'a'), frame('c')], { a: true, v: true }, all)).toEqual(['a', 'v']);
  });

  it('leaves out a connected screen whose page was never seen to declare the token', () => {
    const own = (f: FrameModel) => f.id !== 'draft';
    expect(tokenPlan([frame('a'), frame('draft')], { a: true, draft: true }, own)).toEqual(['a']);
  });

  it('waits (null) while no screen is connected, or none that declares it can be checked', () => {
    expect(tokenPlan([frame('a')], {}, all)).toBeNull();
    expect(tokenPlan([frame('a')], { a: true }, () => false)).toBeNull();
  });
});

describe('tokenWant', () => {
  it('is the token and the value its edit asks for, and nothing for another kind of edit', () => {
    const [t] = recordToken([], { name: '--brand', from: 'red', to: 'blue' }, ctx());
    expect(tokenWant(t)).toEqual({ name: '--brand', want: 'blue' });
    expect(tokenWant({ ...t, edit: { ...t.edit, token: undefined } } as never)).toBeNull();
  });
});
