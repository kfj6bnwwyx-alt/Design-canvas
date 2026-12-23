import { describe, expect, it } from 'vitest';
import { mostProminent, takeOrder, withShapes } from './prominent.ts';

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

describe('withShapes', () => {
  const ordinary = (n: number, area = 100) =>
    Array.from({ length: n }, (_, i) => ({ name: `e${i}`, area, shape: false }));
  const shape = (name: string, area: number) => ({ name, area, shape: true });

  it('keeps everything when it fits, in document order', () => {
    const found = [...ordinary(2), shape('s', 16), ...ordinary(1)];
    expect(withShapes(found, 10, 3)).toEqual(found);
  });

  it('keeps a share for shapes on a page with more elements of its own than the map holds, losing the smallest elements', () => {
    const big = ordinary(8, 100);
    const small = ordinary(2, 1).map((e, i) => ({ ...e, name: `small${i}` }));
    const found = [
      ...big.slice(0, 4),
      shape('icon', 16),
      shape('tiny', 4),
      ...small,
      ...big.slice(4),
      shape('big', 64),
    ];
    const kept = withShapes(found, 10, 2).map((f) => f.name);
    expect(kept).toHaveLength(10);
    // The two largest shapes take the share; the smallest elements make room, the large ones all stay.
    expect(kept).toEqual(['e0', 'e1', 'e2', 'e3', 'icon', 'e4', 'e5', 'e6', 'e7', 'big']);
  });

  it('gives shapes no more than they need of the share, and the rest of the room when the elements leave some', () => {
    const found = [...ordinary(12), shape('icon', 16)];
    expect(withShapes(found, 10, 3).filter((f) => !f.shape)).toHaveLength(9);
    const roomy = [...ordinary(3), shape('a', 16), shape('b', 9), shape('c', 25)];
    expect(withShapes(roomy, 5, 1).map((f) => f.name)).toEqual(['e0', 'e1', 'e2', 'a', 'c']);
  });
});

describe('takeOrder', () => {
  it('takes the shapes kept room for first, then the largest elements, then the other shapes', () => {
    const items = [
      { name: 'a', area: 10, shape: false },
      { name: 's1', area: 1, shape: true },
      { name: 's2', area: 3, shape: true },
      { name: 'b', area: 90, shape: false },
    ];
    expect(takeOrder(items, 1).map((i) => i.name)).toEqual(['s2', 'b', 'a', 's1']);
  });
});
