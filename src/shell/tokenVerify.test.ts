import { describe, expect, it } from 'vitest';
import type { FrameModel } from './board.ts';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange } from './edits.ts';
import { recordToken } from './tokenEdits.ts';
import { noScreenCanCheck, sameTokenValue, tokenDifferences, tokenPlan, tokenWant } from './tokenVerify.ts';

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

describe('noScreenCanCheck', () => {
  const [token] = recordToken([], { name: '--brand', from: '#111111', to: '#ff0000' }, ctx());
  const [element] = recordChange([], el('a'), 'font-size', same('14px', '16px'), same('14px', '16px'), ctx());
  const frame = (id: string) => ({ id, path: '/', device: 'Laptop', x: 0, y: 0 }) as FrameModel;
  const frames = [frame('a'), frame('draft')];
  const only = (id: string) => (f: FrameModel) => f.id === id;

  it('holds for an applied token edit when no connected screen declares the token', () => {
    expect(noScreenCanCheck(token, 'applied', frames, { a: true, draft: true }, () => false)).toBe(true);
    expect(noScreenCanCheck(token, 'applied', frames, {}, () => true)).toBe(true);
    expect(noScreenCanCheck(token, 'applied', frames, { draft: true }, only('a'))).toBe(true);
  });

  it('does not hold while one connected screen declares it', () => {
    expect(noScreenCanCheck(token, 'applied', frames, { a: true, draft: true }, only('a'))).toBe(false);
  });

  it('does not hold while a connected screen’s page has yet to report its tokens', () => {
    const connected = { a: true, draft: true };
    expect(noScreenCanCheck(token, 'applied', frames, connected, () => false, only('draft'))).toBe(false);
    expect(
      noScreenCanCheck(
        token,
        'applied',
        frames,
        connected,
        () => false,
        () => true,
      ),
    ).toBe(true);
    expect(noScreenCanCheck(token, 'applied', frames, { draft: true }, () => false, only('draft'))).toBe(true);
  });

  it('asks the screens about this edit’s token', () => {
    const asked: string[] = [];
    noScreenCanCheck(token, 'applied', frames, { a: true }, (_f, name) => !!asked.push(name));
    expect(asked).toEqual(['--brand']);
  });

  it('does not hold for an edit that is not applied, or is not a token’s', () => {
    for (const state of ['unsent', 'changed', 'pending', 'verified', 'failed'] as const)
      expect(noScreenCanCheck(token, state, frames, {}, () => false)).toBe(false);
    expect(noScreenCanCheck(element, 'applied', frames, {}, () => false)).toBe(false);
  });
});
