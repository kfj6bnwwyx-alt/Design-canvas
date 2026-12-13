import { afterEach, describe, expect, it, vi } from 'vitest';
import { nudges } from './nudges.ts';
import { WatchBook, type WatchEntry } from './watchBook.ts';

afterEach(() => {
  vi.useRealTimers();
  nudges.set('a', 0);
  nudges.set('b', 0);
});

describe('WatchBook', () => {
  it('makes a screen its watch once, and peeks without making one', () => {
    const book = new WatchBook();
    expect(book.peek('a')).toBeUndefined();
    const first = book.entry('a');
    expect(book.entry('a')).toBe(first);
    expect(book.peek('a')).toBe(first);
  });

  it('drops a watch with its timer and its taller window', () => {
    vi.useFakeTimers();
    const book = new WatchBook();
    const fired = vi.fn();
    book.entry('a').timer = setTimeout(fired, 100) as unknown as WatchEntry['timer'];
    nudges.set('a', 8);
    book.drop('a');
    vi.advanceTimersByTime(200);
    expect(fired).not.toHaveBeenCalled();
    expect(nudges.get('a')).toBe(0);
    expect(book.peek('a')).toBeUndefined();
  });

  it('drops one that is not there without trouble, and every one on dropAll', () => {
    const book = new WatchBook();
    book.drop('nope');
    book.entry('a');
    book.entry('b');
    nudges.set('b', 8);
    book.dropAll();
    expect(book.peek('a')).toBeUndefined();
    expect(book.peek('b')).toBeUndefined();
    expect(nudges.get('b')).toBe(0);
  });
});
