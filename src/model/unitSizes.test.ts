import { describe, expect, it } from 'vitest';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { ctx, el, same } from './editFixtures.ts';
import { recordChange, type TrackedEdit } from './edits.ts';
import { sameCssValueIn, unitsFor } from './unitSizes.ts';

const sized = (rootFontSize: number | undefined, fontSize = '20px') =>
  ({ ...el('a'), rootFontSize, styles: { 'font-size': fontSize } }) as unknown as ElementSnapshot;

describe('sameCssValueIn', () => {
  it('works rem and em out against the sizes it is given', () => {
    const units = { rem: 16, em: 20 };
    expect(sameCssValueIn('1rem', '16px', units)).toBe(true);
    expect(sameCssValueIn('1.5em', '30px', units)).toBe(true);
    expect(sameCssValueIn('1rem 2em', '16px 40px', units)).toBe(true);
    expect(sameCssValueIn('1rem', '17px', units)).toBe(false);
  });

  it('leaves what it cannot work out as written', () => {
    expect(sameCssValueIn('1rem', '16px', {})).toBe(false);
    expect(sameCssValueIn('50%', '160px', { rem: 16, em: 16 })).toBe(false);
    expect(sameCssValueIn('50%', '50%', {})).toBe(true);
  });
});

describe('unitsFor', () => {
  it('takes the root from the snapshot and the element size for an em', () => {
    expect(unitsFor(sized(10), 'padding-top', undefined)).toEqual({ rem: 10, em: 20 });
    expect(unitsFor(el('a'), 'padding-top', undefined)).toEqual({});
  });

  it('knows no em for a font size, or once the edit changes the font size', () => {
    expect(unitsFor(sized(16), 'font-size', undefined)).toEqual({ rem: 16 });
    const t = recordChange([], sized(16), 'font-size', same('20px', '24px'), same('20px', '24px'), ctx());
    expect(unitsFor(sized(16), 'padding-top', t[0])).toEqual({ rem: 16 });
  });
});

describe('recordChange with rem and em', () => {
  const verified = () => true;
  const first = (): TrackedEdit[] =>
    recordChange([], sized(16), 'padding-top', same('12px', '1rem'), same('12px', '1rem'), ctx());
  const typed16 = (root: number | undefined) =>
    recordChange(first(), sized(root), 'padding-top', same('12px', '16px'), same('12px', '16px'), ctx(verified));

  it('drops going back to a verified 1rem by typing 16px', () => {
    expect(typed16(16)).toEqual([]);
  });

  it('keeps it when the root is not what makes them equal', () => {
    expect(typed16(10)[0].edit.changes).toEqual([{ prop: 'padding-top', from: '1rem', to: '16px' }]);
  });

  it('keeps a change the snapshot has no root size for, as before', () => {
    expect(typed16(undefined)).toHaveLength(1);
  });
});
