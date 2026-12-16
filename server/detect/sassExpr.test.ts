import { describe, expect, it } from 'vitest';
import { evaluate, inPx, type Resolve, unread } from './sassExpr.ts';

const vars: Record<string, string> = { a: '2rem', b: '$a * 2' };
const resolve: Resolve = (name) => (name in vars ? evaluate(vars[name], resolve) : unread());

const px = (text: string) => {
  const r = evaluate(text, resolve);
  return r.ok ? inPx(r.value) : null;
};

describe('evaluate', () => {
  it('reads numbers in rem and px, and a plain zero', () => {
    expect(px('1.5rem')).toBe(24);
    expect(px('.25rem')).toBe(4);
    expect(px('12px')).toBe(12);
    expect(px('0')).toBe(0);
    expect(px('5')).toBeNull();
  });

  it('follows variables and works out products, quotients, sums and differences', () => {
    expect(px('$b')).toBe(64);
    expect(px('$a * .5')).toBe(16);
    expect(px('$a / 4')).toBe(8);
    expect(px('$a + 1rem')).toBe(48);
    expect(px('$a - .5rem')).toBe(24);
    expect(px('($a + 1rem) * 2')).toBe(96);
    expect(px('2 * $a')).toBe(64);
    expect(px('math.div($a, 2)')).toBe(16);
    expect(px('-$a')).toBe(-32);
    expect(px('1 + 1 * 2px')).toBeNull();
  });

  it('respects precedence', () => {
    expect(px('1rem + 1rem * 2')).toBe(48);
    expect(px('2rem - 1rem - .5rem')).toBe(8);
  });

  it('does not read what is not plain', () => {
    for (const text of [
      'darken(#00f, 5%)',
      '1vw',
      '2em',
      '10%',
      '1rem + 2px',
      '1rem * 1rem',
      '$nothing',
      '1rem 2rem',
      '1rem /',
      '(1rem',
      '1rem / 0',
      'calc(1rem + 2px)',
      '1rem -2px',
    ]) {
      expect(evaluate(text, resolve).ok, text).toBe(false);
    }
  });

  it('says which variable it could not read', () => {
    const blaming: Resolve = () => unread('inner');
    expect(evaluate('1rem * $x', blaming)).toEqual({ ok: false, blame: 'inner' });
  });
});
