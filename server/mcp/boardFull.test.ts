import { describe, expect, it } from 'vitest';
import type { NamedThing } from '../../src/shared/names.ts';
import { MAX_SCREENS } from '../../src/shared/proposal.ts';
import { whyBoardFull } from './boardFull.ts';

const screen = (page: string, device: string): NamedThing => ({
  name: `${page} ${device}`,
  kind: 'screen',
  page,
  device,
});
const full = Array.from({ length: MAX_SCREENS }, (_, i) => screen(`/p${i}`, 'Laptop'));

describe('whyBoardFull', () => {
  it('lets anything through below the limit', () => {
    expect(whyBoardFull(full.slice(1), { page: '/new' })).toBeNull();
  });

  it('refuses a new page at the limit, saying how many the board holds and how to make room', () => {
    const why = whyBoardFull(full, { page: '/new' });
    expect(why).toContain(String(MAX_SCREENS));
    expect(why).toContain('remove_screen');
  });

  it('refuses a page shown at another size', () => {
    expect(whyBoardFull(full, { page: '/p3', device: 'Mobile' })).not.toBeNull();
  });

  it('lets a page already on the board at that size through, to be answered as existing', () => {
    expect(whyBoardFull(full, { page: '/p3' })).toBeNull();
    expect(whyBoardFull(full, { page: '/p3', device: 'Laptop' })).toBeNull();
  });

  it('lets a page on the board at another size through when no size was named', () => {
    expect(
      whyBoardFull(
        full.map((s) => ({ ...s, device: 'Tablet' })),
        { page: '/p3', anySize: true },
      ),
    ).toBeNull();
    expect(whyBoardFull(full, { page: '/new', anySize: true })).not.toBeNull();
  });

  it('leaves an option with no size to the canvas, which knows the size of its screen', () => {
    expect(whyBoardFull(full, { page: '/new', optionOf: '/p3' })).toBeNull();
  });
});
