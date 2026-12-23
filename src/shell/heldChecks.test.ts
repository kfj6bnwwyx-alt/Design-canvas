import { describe, expect, it } from 'vitest';
import { HeldChecks } from './heldChecks.ts';

const checks = [{ frameId: 'a', expected: {} }];

describe('HeldChecks', () => {
  let loads = 0;
  const held = new HeldChecks(() => loads);

  it('lets a value no screen shows be looked at again once a page loads or the changes move', () => {
    held.hold('e', ['x'], checks, 'why', false);
    expect(held.reason('e')).toBe('why');
    expect(held.holds('e', ['x'], checks)).toBe(true);
    expect(held.holds('e', ['y'], checks)).toBe(false);
    loads++;
    expect(held.holds('e', ['x'], checks)).toBe(false);
  });

  it('keeps an element that was lost held through page loads, until it is found, and remembers that', () => {
    held.hold('m', ['x'], checks, 'gone', true);
    loads++;
    expect(held.holds('m', ['x'], checks)).toBe(true);
    held.found('m');
    expect(held.holds('m', ['x'], checks)).toBe(false);
    expect(held.reloadedBefore('m')).toBe(true);
    held.forget('m');
    expect(held.reloadedBefore('m')).toBe(false);
  });
});
