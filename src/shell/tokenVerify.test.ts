import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange } from './edits.ts';
import { recordToken } from './tokenEdits.ts';
import { addedWaitsForAScreen, noScreenCanCheck, tokenDifferences, tokenPlan, tokenWant } from './tokenVerify.ts';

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

describe('tokenDifferences for a reference', () => {
  const page = (b: { value: string; declared?: string }) => [
    { name: '--a', value: '#123456' },
    { name: '--b', ...b },
  ];

  it('is met when the page declares the reference and it computes to what the other token does', () => {
    expect(tokenDifferences('--b', 'var(--a)', page({ value: '#123456', declared: 'var(--a)' }))).toEqual([]);
  });

  it('is not met by a literal that happens to equal the other token, which is no reference', () => {
    expect(tokenDifferences('--b', 'var(--a)', page({ value: '#123456' }))).toEqual([
      '--b: wanted var(--a), declared as #123456',
    ]);
  });

  it('is not met when the page points at another token', () => {
    expect(tokenDifferences('--b', 'var(--a)', page({ value: '#ff0000', declared: 'var(--c)' }))).toEqual([
      '--b: wanted var(--a), declared as var(--c)',
    ]);
  });

  it('is not met when it points where wanted but doesn’t compute to what that token does', () => {
    expect(tokenDifferences('--b', 'var(--a)', page({ value: '#ff0000', declared: 'var(--a)' }))).toEqual([
      '--b: points at --a but computes to #ff0000, and --a is #123456',
    ]);
  });

  it('takes a reference with spaces and a computed value in another notation', () => {
    const read = [
      { name: '--a', value: 'rgb(18, 52, 86)' },
      { name: '--b', value: '#123456', declared: 'var( --a )' },
    ];
    expect(tokenDifferences('--b', 'var(--a)', read)).toEqual([]);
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

  it('does not hold for a new token, which the stylesheets can answer for', () => {
    const [made] = recordToken([], { name: '--clay', from: '', to: '#111111', added: true }, ctx());
    expect(noScreenCanCheck(made, 'applied', frames, {}, () => false)).toBe(false);
    // Where they can't (a deployed site), it waits for a screen as any other.
    const never = () => true;
    expect(noScreenCanCheck(made, 'applied', frames, {}, () => false, never, true)).toBe(true);
  });

  it('says a new token waits for a screen to load, where there are screens and none has', () => {
    const [made] = recordToken([], { name: '--clay', from: '', to: '#111111', added: true }, ctx());
    expect(addedWaitsForAScreen(made, 'applied', frames, {})).toBe(true);
    expect(addedWaitsForAScreen(made, 'applied', frames, { a: true })).toBe(false);
    expect(addedWaitsForAScreen(made, 'applied', [], {})).toBe(false);
    expect(addedWaitsForAScreen(made, 'verified', frames, {})).toBe(false);
    expect(addedWaitsForAScreen(token, 'applied', frames, {})).toBe(false);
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
