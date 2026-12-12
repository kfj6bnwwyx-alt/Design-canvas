import { describe, expect, it } from 'vitest';
import { mostProminent } from './prominent.ts';

const el = (name: string, area: number) => ({ name, area });

describe('mostProminent', () => {
  it('keeps everything, as it was, when it fits', () => {
    const items = [el('a', 1), el('b', 9)];
    expect(mostProminent(items, 2)).toBe(items);
  });

  it('drops the smallest, not the last, and keeps document order', () => {
    const items = [el('a', 5), el('b', 1), el('c', 9), el('d', 2), el('footer', 7)];
    expect(mostProminent(items, 3).map((i) => i.name)).toEqual(['a', 'c', 'footer']);
  });

  it('breaks a tie by keeping the earlier one', () => {
    const items = [el('a', 4), el('b', 4), el('c', 4)];
    expect(mostProminent(items, 2).map((i) => i.name)).toEqual(['a', 'b']);
  });
});
