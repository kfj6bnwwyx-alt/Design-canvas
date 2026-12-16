import { describe, expect, it } from 'vitest';
import { CHANGE_GAP, SnapshotChanges } from './snapshotChanges.ts';

describe('SnapshotChanges', () => {
  it('marks a page whose snapshot at a width differs from the last one', () => {
    let now = 1000;
    const c = new SnapshotChanges(() => now);
    c.note('/a', 390, '<p>1</p>');
    expect(c.at('/a')).toBeNull();
    now = 2000;
    c.note('/a', 390, '<p>1</p>');
    expect(c.at('/a')).toBeNull();
    now = 3000;
    c.note('/a', 390, '<p>2</p>');
    expect(c.at('/a')).toBe(3000);
    expect(c.at('/b')).toBeNull();
  });

  it('compares a width with itself only, and a page without its hash', () => {
    const c = new SnapshotChanges(() => 5);
    c.note('/a', 390, 'x');
    c.note('/a', 1280, 'y');
    expect(c.at('/a')).toBeNull();
    c.note('/a#top', 390, 'z');
    expect(c.at('/a')).toBe(5);
  });

  it('a page that changes every time marks once in a while', () => {
    let now = 0;
    const c = new SnapshotChanges(() => now);
    c.note('/a', 1, '0');
    now = 10;
    c.note('/a', 1, '1');
    now = 20;
    c.note('/a', 1, '2');
    expect(c.at('/a')).toBe(10);
    now = 10 + CHANGE_GAP;
    c.note('/a', 1, '3');
    expect(c.at('/a')).toBe(10 + CHANGE_GAP);
  });
});
