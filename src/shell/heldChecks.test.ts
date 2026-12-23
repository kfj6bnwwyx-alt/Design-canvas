import { describe, expect, it } from 'vitest';
import { HeldChecks } from './heldChecks.ts';

const checks = [{ frameId: 'a', expected: {} }];

describe('HeldChecks', () => {
  let loads = 0;
  const held = new HeldChecks(() => loads);

  it('lets a value no screen shows be looked at again once a page loads or the changes move', () => {
    held.hold('e', ['x'], checks, 'why');
    expect(held.reason('e')).toBe('why');
    expect(held.holds('e', ['x'], checks)).toBe(true);
    expect(held.holds('e', ['y'], checks)).toBe(false);
    loads++;
    expect(held.holds('e', ['x'], checks)).toBe(false);
    held.forget('e');
    expect(held.reason('e')).toBeUndefined();
  });
});
