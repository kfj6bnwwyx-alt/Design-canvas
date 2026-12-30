import { describe, expect, it, vi } from 'vitest';
import { betterToken, createTokenHints, hintFor } from './tokenHint.ts';

const sizes = [
  { name: '--radius-8', value: '8px', usedBy: ['--radius-control'] },
  { name: '--radius-control', value: '8px', pointsAt: '--radius-8' },
];
const choices = { colors: [], sizes };

describe('betterToken', () => {
  it('gives the one fitting token that points straight at the raw one', () => {
    expect(betterToken('border-radius', '--radius-8', sizes)).toBe('--radius-control');
  });

  it('says nothing where two do, the field is another’s, or the token isn’t raw', () => {
    const two = [...sizes, { name: '--radius-card', value: '8px', pointsAt: '--radius-8' }];
    expect(betterToken('border-radius', '--radius-8', two)).toBeNull();
    expect(betterToken('padding-top', '--radius-8', sizes)).toBeNull();
    expect(betterToken('border-radius', '--radius-control', sizes)).toBeNull();
    expect(betterToken('border-radius', undefined, sizes)).toBeNull();
  });
});

describe('hintFor', () => {
  const sides = ['padding-top', 'padding-right', 'padding-bottom', 'padding-left'] as const;
  const space = [
    { name: '--space-2', value: '8px', usedBy: ['--space-field'] },
    { name: '--space-field', value: '8px', pointsAt: '--space-2' },
  ];
  const pads = { colors: [], sizes: space };
  const tokens = Object.fromEntries(sides.map((s) => [s, '--space-2']));
  const none = () => false;

  it('is one hint for all the sides changed to the same raw value', () => {
    expect(hintFor(sides, tokens, new Set(sides), pads, none)).toEqual({ token: '--space-field', props: [...sides] });
  });

  it('is only for what this edit changed, and not for a property closed', () => {
    const one = new Set(['padding-left']);
    expect(hintFor(sides, tokens, new Set(), pads, none)).toBeNull();
    expect(hintFor(sides, tokens, one, pads, none)?.props).toEqual(['padding-left']);
    expect(hintFor(sides, tokens, one, pads, (p) => p === 'padding-left')).toBeNull();
  });

  it('asks the colour tokens of a colour field', () => {
    const radius = { 'border-radius': '--radius-8' };
    expect(hintFor(['border-radius'], radius, new Set(['border-radius']), choices, none)?.token).toBe(
      '--radius-control',
    );
    expect(hintFor(['color'], { color: '--radius-8' }, new Set(['color']), choices, none)).toBeNull();
  });
});

describe('the closed hints', () => {
  it('keeps what was closed and tells who listens', () => {
    const hints = createTokenHints();
    const heard = vi.fn();
    const stop = hints.subscribe(heard);
    hints.close(['color']);
    expect(hints.isClosed('color')).toBe(true);
    expect(hints.isClosed('padding-top')).toBe(false);
    expect(heard).toHaveBeenCalledOnce();
    stop();
    hints.close(['padding-top']);
    expect(heard).toHaveBeenCalledOnce();
  });
});
