import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { TrackedEdit } from '../model/edits.ts';
import { PlacedInstances } from './placedInstances.ts';

const PLACE = 'src/B.tsx:5:5';
const frame = (path: string, id = 'a') => ({ id, path }) as FrameModel;
const mk = (elementId: string, source = PLACE) =>
  ({
    elementId,
    edit: {
      element: { page: '/', source },
      componentReach: { name: 'B', file: 'src/B.tsx', line: 3, reach: 'every' },
    },
  }) as unknown as TrackedEdit;
const said = (count: number, more: object = {}) =>
  ({ type: 'placed', id: 'e1', place: PLACE, count, capped: false, settled: true, ...more }) as const;

describe('which screens have an instance to preview a change on', () => {
  it('is known once a page that has arrived says it has none, for as long as the screen is on that page', () => {
    const placed = new PlacedInstances();
    expect(placed.hasNone(mk('e1'), frame('/'))).toBe(false);
    placed.heard('a', '/', said(0, { settled: false }));
    expect(placed.hasNone(mk('e1'), frame('/'))).toBe(false);
    placed.heard('a', '/', said(0));
    expect(placed.hasNone(mk('e1'), frame('/'))).toBe(true);
    expect(placed.hasNone(mk('e2'), frame('/'))).toBe(false);
    expect(placed.hasNone(mk('e1', 'src/B.tsx:9:5'), frame('/'))).toBe(false);
    expect(placed.hasNone(mk('e1'), frame('/orders'))).toBe(false);
    placed.heard('a', '/', said(2));
    expect(placed.hasNone(mk('e1'), frame('/'))).toBe(false);
  });

  it('says which edits had more instances than are previewed, on the screens there are', () => {
    const placed = new PlacedInstances();
    placed.heard('a', '/', said(500, { capped: true }));
    expect(placed.isCapped(mk('e1'), [frame('/')])).toBe(true);
    expect(placed.isCapped(mk('e2'), [frame('/')])).toBe(false);
    expect(placed.isCapped(mk('e1'), [frame('/', 'b')])).toBe(false);
    placed.heard('a', '/', said(3));
    expect(placed.isCapped(mk('e1'), [frame('/')])).toBe(false);
  });
});
