import { describe, expect, it } from 'vitest';
import { SheetWaits } from './sheetWaits.ts';

describe('SheetWaits', () => {
  it('refuses a wait that would go round, directly or through others', () => {
    const waits = new SheetWaits();
    expect(waits.wait('a', 'a')).toBe(false);
    expect(waits.wait('a', 'b')).toBe(true);
    expect(waits.wait('b', 'c')).toBe(true);
    expect(waits.wait('b', 'a')).toBe(false);
    expect(waits.wait('c', 'a')).toBe(false);
  });

  it('lets two sheets import the same one', () => {
    const waits = new SheetWaits();
    expect(waits.wait('a', 'c')).toBe(true);
    expect(waits.wait('b', 'c')).toBe(true);
    expect(waits.wait('a', 'b')).toBe(true);
  });
});
