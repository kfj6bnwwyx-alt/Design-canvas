import { describe, expect, it } from 'vitest';
import { type Owner, UNKNOWN_WHYS } from '../shared/components.ts';
import { alikeOf, labelFor } from './componentLabel.ts';
import { canMake } from './makeForm.ts';

const button = {
  kind: 'component',
  id: 'a#Button',
  name: 'Button',
  file: 'a',
  line: 3,
  declaredAt: 1,
  uses: 6,
} satisfies Owner;
const page: Owner = { kind: 'page', file: 'p', line: 3 };
const unsure: Owner = { kind: 'unknown', why: 'several' };

describe('labelFor', () => {
  it('names a component and says how far it is used, whatever looks alike', () => {
    expect(labelFor(button, 9, true)).toEqual({
      kind: 'component',
      title: 'Component: Button',
      note: 'Used in 6 files',
    });
    expect(labelFor({ ...button, uses: 1 }, 0, true).note).toBe('Used in 1 file');
    expect(labelFor({ ...button, uses: 0 }, 0, true).note).toBe('No uses found');
  });

  it('tells a one-off on a page from one that looks repeated', () => {
    expect(labelFor(page, 0, true)).toEqual({ kind: 'one-off', title: 'One-off' });
    expect(labelFor(page, 5, true)).toEqual({ kind: 'repeated', title: 'Looks repeated', note: '5 alike' });
  });

  it('is not sure where it cannot tell, and says why', () => {
    expect(labelFor(unsure, 2, false)).toMatchObject({ title: 'Looks repeated', why: expect.any(String) });
    for (const why of UNKNOWN_WHYS.filter((w) => w !== 'layout')) {
      const label = labelFor({ kind: 'unknown', why }, 0, false);
      expect(label.title).toBe('Not sure');
      expect(label.why).toMatch(/\.$/);
      expect(label.why).not.toContain('visual-canvas/vite');
    }
  });

  it('names the plugin only where the project can use it, and it would help', () => {
    expect(labelFor(unsure, 0, true).why).toContain('visual-canvas/vite');
    expect(labelFor({ kind: 'unknown', why: 'mayBePage' }, 0, true).why).not.toContain('visual-canvas/vite');
  });

  it('is not sure when the server could not be asked', () => {
    expect(labelFor(null, 0, true)).toMatchObject({ kind: 'unsure', why: expect.stringContaining('again') });
  });
});

describe('alikeOf: how many others are like the element', () => {
  it('goes by the page’s own count until Show similar has counted', () => {
    expect(alikeOf(3, null)).toBe(2);
    expect(alikeOf(1, null)).toBe(0);
    expect(alikeOf(3, 1)).toBe(0);
    expect(alikeOf(1, 6)).toBe(5);
  });

  it('says Layout for what goes around pages, and offers no more than for not sure', () => {
    const layout: Owner = { kind: 'unknown', why: 'layout' };
    const label = labelFor(layout, 0, true);
    expect(label).toEqual({ kind: 'layout', title: 'Layout', why: expect.stringContaining('each page inside it') });
    expect(labelFor(layout, 2, true)).toMatchObject({ title: 'Looks repeated' });
    expect(canMake(label.kind)).toBe(false);
  });
});
