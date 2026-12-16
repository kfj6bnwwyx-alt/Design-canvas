import { describe, expect, it } from 'vitest';
import { bySize, matching, sizeOf } from './sizeTokens.ts';

const c = (name: string, value: string) => ({ name, value });

describe('sizeOf', () => {
  it('reads lengths and numbers in px, with rem and em as 16', () => {
    expect(sizeOf('12px')).toBe(12);
    expect(sizeOf('1.5rem')).toBe(24);
    expect(sizeOf('0.5')).toBe(0.5);
    expect(sizeOf('50%')).toBe(50);
  });
  it('gives null for what is not one size', () => {
    expect(sizeOf('calc(1px + 2px)')).toBeNull();
    expect(sizeOf('4px 8px')).toBeNull();
  });
});

describe('bySize', () => {
  it('puts the smallest first and unreadable values last', () => {
    const out = bySize([c('--l', '2rem'), c('--x', 'calc(1px)'), c('--s', '4px'), c('--m', '16px')]);
    expect(out.map((o) => o.name)).toEqual(['--s', '--m', '--l', '--x']);
  });
  it('keeps the order of equal sizes', () => {
    expect(bySize([c('--b', '8px'), c('--a', '0.5rem')]).map((o) => o.name)).toEqual(['--b', '--a']);
  });
});

describe('matching', () => {
  const all = [c('--space-2', '8px'), c('--space-3', '12px'), c('--gap', '1rem')];
  it('finds by name or value', () => {
    expect(matching(all, 'space').length).toBe(2);
    expect(matching(all, '12').map((m) => m.name)).toEqual(['--space-3']);
    expect(matching(all, '--gap').length).toBe(1);
  });
  it('gives everything for an empty query', () => {
    expect(matching(all, '  ').length).toBe(3);
  });
});
