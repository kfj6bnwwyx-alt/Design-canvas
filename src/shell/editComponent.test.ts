import { describe, expect, it, vi } from 'vitest';
import { editComponent, pagesUsing } from './editComponent.ts';

const detail = {
  usedIn: [
    { file: 'src/Home.tsx', count: 2, route: '/' },
    { file: 'src/Order.tsx', count: 1, route: '/orders/:id' },
    { file: 'src/Card.tsx', count: 1 },
  ],
};

describe('Edit component', () => {
  it('goes to one on the board, with every one chosen', () => {
    const calls: string[] = [];
    editComponent(
      detail,
      () => calls.push('go'),
      vi.fn(),
      () => calls.push('every'),
    )?.();
    expect(calls).toEqual(['every', 'go']);
  });

  it('with none on the board, asks for the pages that use it', () => {
    const add = vi.fn();
    editComponent(detail, null, add, vi.fn())?.();
    expect(add).toHaveBeenCalledWith(['/']);
    expect(pagesUsing(detail)).toEqual(['/']);
    expect(editComponent({ usedIn: [] }, null, add, vi.fn())).toBeNull();
  });
});
