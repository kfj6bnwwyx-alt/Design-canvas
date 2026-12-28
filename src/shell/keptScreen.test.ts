import { describe, expect, it } from 'vitest';
import { keptAfterGone, stillKept, tabScreenId } from './keptScreen.ts';
import type { Selection } from './selection.ts';

const element = { kind: 'element', frameId: 'f', el: { id: 'e' } } as unknown as Selection;
const screen: Selection = { kind: 'frame', id: 'g' };
const frames = [{ id: 'f' }, { id: 'g' }];

describe('keptAfterGone', () => {
  it('keeps the screen whose selected element went by itself', () => {
    expect(keptAfterGone(null, element, 'f')).toBe('f');
  });

  it('keeps nothing more for a screen whose element was not the selection', () => {
    expect(keptAfterGone(null, element, 'g')).toBeNull();
    expect(keptAfterGone(null, screen, 'g')).toBeNull();
    expect(keptAfterGone(null, null, 'f')).toBeNull();
    // Said twice, as a page does that takes the element out and then loads again.
    expect(keptAfterGone('f', null, 'f')).toBe('f');
  });
});

describe('stillKept', () => {
  it('is kept while nothing is selected and the screen is on the board', () => {
    expect(stillKept('f', null, frames)).toBe('f');
    expect(stillKept('f', null, undefined)).toBe('f');
  });

  it('goes once something is selected, or the screen leaves the board', () => {
    expect(stillKept('f', screen, frames)).toBeNull();
    expect(stillKept('f', element, frames)).toBeNull();
    expect(stillKept('f', { kind: 'note', id: 'n' }, frames)).toBeNull();
    expect(stillKept('f', null, [{ id: 'g' }])).toBeNull();
  });
});

describe('tabScreenId', () => {
  it('is the selection’s screen, else the one kept while nothing is selected', () => {
    expect(tabScreenId(element, null)).toBe('f');
    expect(tabScreenId(screen, 'f')).toBe('g');
    expect(tabScreenId({ kind: 'note', id: 'n' }, 'f')).toBeNull();
    expect(tabScreenId(null, 'f')).toBe('f');
    expect(tabScreenId(null, null)).toBeNull();
  });
});
