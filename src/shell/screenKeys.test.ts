import { describe, expect, it } from 'vitest';
import { ScreenKeys } from './screenFocus.ts';

describe('the times keys were pressed in screens', () => {
  const a = {} as Element;
  const b = {} as Element;
  const focusedOn = (el: Element) => (i: Element | undefined) => i === el;

  it('are kept only while focus is in that screen', () => {
    const keys = new ScreenKeys(focusedOn(a));
    keys.keyed('u0', a, 10);
    keys.keyed('u1', b, 20);
    expect(keys.last('u0')).toBe(10);
    expect(keys.last('u1')).toBeUndefined();
  });

  it('are not made up for a screen that has no iframe, and are forgotten with the screen', () => {
    const keys = new ScreenKeys(() => true);
    keys.keyed('u0', undefined, 10);
    expect(keys.last('u0')).toBeUndefined();
    keys.keyed('u0', a, 10);
    keys.forget('u0');
    expect(keys.last('u0')).toBeUndefined();
  });
});
