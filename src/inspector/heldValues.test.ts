// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest';
import { HeldValues } from './heldValues.ts';

const el = () => document.createElement('div');

describe('HeldValues', () => {
  it('asks the page once for the same value in the same state, and again when the state changes', () => {
    const ask = vi.fn(() => true);
    let state = 'a';
    const held = new HeldValues(ask, () => state);
    const e = el();
    expect(held.holds(e, 'color', 'var(--x)')).toBe(true);
    expect(held.holds(e, 'color', 'var(--x)')).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
    state = 'b';
    held.holds(e, 'color', 'var(--x)');
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('keeps a no as well as a yes, and each element, prop and value apart', () => {
    const ask = vi.fn(() => false);
    const held = new HeldValues(ask, () => '');
    const [a, b] = [el(), el()];
    expect(held.holds(a, 'color', 'var(--x)')).toBe(false);
    expect(held.holds(a, 'color', 'var(--x)')).toBe(false);
    held.holds(b, 'color', 'var(--x)');
    held.holds(a, 'padding-top', 'var(--x)');
    held.holds(a, 'color', 'var(--y)');
    expect(ask).toHaveBeenCalledTimes(4);
  });

  it('forgets an element’s answers once it has a great many, so it never grows without bound', () => {
    const ask = vi.fn(() => true);
    const held = new HeldValues(ask, () => '');
    const e = el();
    for (let i = 0; i < 500; i++) held.holds(e, 'color', `var(--v${i})`);
    expect(ask).toHaveBeenCalledTimes(500);
    held.holds(e, 'color', 'var(--v499)');
    expect(ask.mock.calls.length).toBeLessThanOrEqual(501);
  });
});
