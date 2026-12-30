import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { cornersOpen, isMixed, isOval, withCorner } from './cornerFields.ts';

const el = (radius: string, more: Partial<ElementSnapshot> = {}) =>
  ({ styles: { 'border-radius': radius }, ...more }) as ElementSnapshot;
const TL = 'border-top-left-radius';

describe('withCorner', () => {
  it('keeps the token on the other corners', () => {
    const one = el('8px', { tokens: { 'border-radius': '--card-radius' } });
    expect(withCorner(one, TL, '0px')).toBe('0px var(--card-radius) var(--card-radius)');
  });

  it('keeps each corner its own token', () => {
    const own = el('4px 8px', { cornerTokens: { 'border-top-right-radius': '--b' } });
    expect(withCorner(own, TL, '2px')).toBe('2px var(--b) 4px 8px');
  });

  it('is one value again when all four match', () => {
    expect(withCorner(el('0px 8px 8px'), TL, '8px')).toBe('8px');
  });
});

describe('a radius that differs', () => {
  it('is mixed where corners differ, and not where one value says it all', () => {
    expect([isMixed('0px 8px 8px'), isMixed('8px'), isMixed('8px 8px'), isMixed('20px / 10px')]).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('is oval with a slash', () => {
    expect([isOval('20px / 10px'), isOval('8px'), isOval('')]).toEqual([true, false, false]);
  });
});

describe('cornersOpen', () => {
  const shut = { id: 'a', mixed: false, open: false };

  it('starts open for a mixed radius and closed for one value', () => {
    expect(cornersOpen(null, 'a', true).open).toBe(true);
    expect(cornersOpen(null, 'a', false)).toEqual(shut);
  });

  it('stays open once opened, and closes for another element', () => {
    const open = cornersOpen(null, 'a', true);
    expect(cornersOpen(open, 'a', false).open).toBe(true);
    expect(cornersOpen(open, 'b', false).open).toBe(false);
  });

  it('opens when the radius becomes mixed, and stays as it was otherwise', () => {
    expect(cornersOpen(shut, 'a', true).open).toBe(true);
    const closed = { id: 'a', mixed: true, open: false };
    expect(cornersOpen(closed, 'a', true)).toBe(closed);
  });
});
