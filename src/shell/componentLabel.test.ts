import { describe, expect, it } from 'vitest';
import type { Owner } from '../shared/components.ts';
import { alikeOf, labelFor } from './componentLabel.ts';

const button: Owner = { kind: 'component', id: 'a#Button', name: 'Button', file: 'a', line: 1, uses: 6 };
const page: Owner = { kind: 'page', file: 'p', line: 3 };
const unsure: Owner = { kind: 'unknown', why: 'several' };

describe('labelFor', () => {
  it('names a component and says how far it is used, whatever looks alike', () => {
    expect(labelFor(button, 9)).toEqual({ kind: 'component', title: 'Component: Button', note: 'Used in 6 files' });
    expect(labelFor({ ...button, uses: 1 }, 0)?.note).toBe('Used in 1 file');
    expect(labelFor({ ...button, uses: 0 }, 0)?.note).toBe('No uses found');
  });

  it('tells a one-off on a page from one that looks repeated', () => {
    expect(labelFor(page, 0)).toEqual({ kind: 'one-off', title: 'One-off' });
    expect(labelFor(page, 5)).toEqual({ kind: 'repeated', title: 'Looks repeated', note: '5 alike' });
  });

  it('is not sure where it cannot tell, and says what would help', () => {
    expect(labelFor(unsure, 2)?.title).toBe('Looks repeated');
    const none = labelFor(unsure, 0);
    expect(none?.title).toBe('Not sure');
    for (const why of ['noSource', 'several', 'incomplete', 'notFound'] as const) {
      expect(labelFor({ kind: 'unknown', why }, 0)?.why).toContain('visual-canvas/vite');
    }
  });

  it('says nothing until there is an answer', () => {
    expect(labelFor(null, 3)).toBeNull();
  });
});

describe('alikeOf: how many others are like the element', () => {
  it('goes by the page’s own count until Show similar has counted', () => {
    expect(alikeOf(3, null)).toBe(2);
    expect(alikeOf(1, null)).toBe(0);
    expect(alikeOf(3, 1)).toBe(0);
    expect(alikeOf(1, 6)).toBe(5);
  });
});
