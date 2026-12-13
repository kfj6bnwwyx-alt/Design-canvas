import { describe, expect, it } from 'vitest';
import { nextRow } from './menuNav.ts';

describe('nextRow', () => {
  it('moves down and wraps at the end', () => {
    expect(nextRow(3, 0, 'ArrowDown')).toBe(1);
    expect(nextRow(3, 2, 'ArrowDown')).toBe(0);
  });
  it('moves up and wraps at the start', () => {
    expect(nextRow(3, 2, 'ArrowUp')).toBe(1);
    expect(nextRow(3, 0, 'ArrowUp')).toBe(2);
  });
  it('starts at the first row going down and the last going up from nowhere', () => {
    expect(nextRow(3, -1, 'ArrowDown')).toBe(0);
    expect(nextRow(3, -1, 'ArrowUp')).toBe(2);
  });
  it('goes to the ends with Home and End', () => {
    expect(nextRow(4, 2, 'Home')).toBe(0);
    expect(nextRow(4, 1, 'End')).toBe(3);
  });
  it('ignores other keys and empty lists', () => {
    expect(nextRow(3, 0, 'a')).toBeNull();
    expect(nextRow(0, -1, 'ArrowDown')).toBeNull();
  });
});
