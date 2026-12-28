import { describe, expect, it } from 'vitest';
import type { TreeRow } from '../shared/elementTree.ts';
import { openToSend, sameRows, settled, settledAnswer, treeKeyStep } from './treeState.ts';

const row = (id: string, depth = 0, open: boolean | null = null): TreeRow => ({
  id,
  depth,
  kind: 'box',
  name: id,
  open,
});

/** An open header holding a logo and a closed nav, then a closed main and a leaf. */
const rows = [row('header', 0, true), row('logo', 1), row('nav', 1, false), row('main', 0, false), row('footer')];

const step = (key: string, cursor: string | null) => treeKeyStep(key, key.length === 1, rows, cursor);

describe('treeKeyStep', () => {
  it('right opens a closed row, and goes into an open one', () => {
    expect(step('ArrowRight', 'nav')).toEqual({ kind: 'toggle', id: 'nav', open: true });
    expect(step('ArrowRight', 'header')).toEqual({ kind: 'move', to: 'logo' });
    expect(step('ArrowRight', 'logo')).toEqual({ kind: 'none' });
  });

  it('left closes an open row, and goes to the parent from a closed one', () => {
    expect(step('ArrowLeft', 'header')).toEqual({ kind: 'toggle', id: 'header', open: false });
    expect(step('ArrowLeft', 'nav')).toEqual({ kind: 'move', to: 'header' });
    expect(step('ArrowLeft', 'logo')).toEqual({ kind: 'move', to: 'header' });
  });

  it('left on a top row that is closed does nothing', () => {
    expect(step('ArrowLeft', 'main')).toEqual({ kind: 'none' });
    expect(step('ArrowLeft', 'footer')).toEqual({ kind: 'none' });
    expect(step('ArrowLeft', null)).toEqual({ kind: 'none' });
  });

  it('up and down stop at the ends', () => {
    expect(step('ArrowDown', 'header')).toEqual({ kind: 'move', to: 'logo' });
    expect(step('ArrowUp', 'header')).toEqual({ kind: 'move', to: 'header' });
    expect(step('ArrowDown', 'footer')).toEqual({ kind: 'move', to: 'footer' });
    expect(step('End', 'header')).toEqual({ kind: 'move', to: 'footer' });
    expect(step('Home', 'footer')).toEqual({ kind: 'move', to: 'header' });
  });

  it('starts at the top when no row has the cursor', () => {
    expect(step('ArrowDown', null)).toEqual({ kind: 'move', to: 'header' });
    expect(step('ArrowUp', 'gone')).toEqual({ kind: 'move', to: 'header' });
    expect(treeKeyStep('ArrowDown', false, [], null)).toEqual({ kind: 'none' });
  });

  it('Enter picks, a letter goes to the filter, Escape closes', () => {
    expect(step('Enter', 'nav')).toEqual({ kind: 'pick', id: 'nav' });
    expect(step('Enter', null)).toEqual({ kind: 'none' });
    expect(step('v', 'nav')).toEqual({ kind: 'to-filter' });
    expect(step('Escape', 'nav')).toEqual({ kind: 'close' });
    expect(step('Backspace', 'nav')).toEqual({ kind: 'none' });
  });
});

const view = (cursor: string | null, ...open: string[]) => ({ cursor, open: new Set(open) });

describe('settled', () => {
  it('keeps the cursor on its element when rows come in above it', () => {
    const after = [row('banner'), ...rows];
    expect(settled(view('nav', 'header'), rows, after)).toEqual(view('nav', 'header'));
  });

  it('moves the cursor to the row now in its place when its element is gone', () => {
    const after = rows.filter((r) => r.id !== 'nav');
    expect(settled(view('nav', 'header'), rows, after).cursor).toBe('main');
    expect(settled(view('footer'), rows, [row('header')]).cursor).toBe('header');
    expect(settled(view('footer'), rows, []).cursor).toBeNull();
    expect(settled(view(null), rows, after).cursor).toBeNull();
  });

  it('takes the open rows from the answer: opened parents join and gone rows leave', () => {
    const after = [row('header', 0, true), row('nav', 1, true), row('link', 2), row('main', 0, false)];
    expect(settled(view(null, 'header', 'gone'), rows, after).open).toEqual(new Set(['header', 'nav']));
  });
});

describe('settledAnswer', () => {
  it('leaves the open rows alone for a filter, and settles only the cursor', () => {
    const next = settledAnswer(view('logo', 'header', 'nav'), [row('logo'), row('link')], [row('link')], true, true);
    expect(next.open).toEqual(new Set(['header', 'nav']));
    expect(next.cursor).toBe('link');
  });

  it('carries no place over from the tree to the matches, or back', () => {
    const matches = [row('logo'), row('link')];
    expect(settledAnswer(view('nav'), rows, matches, true, false).cursor).toBeNull();
    expect(settledAnswer(view('link'), matches, rows, false, true).cursor).toBeNull();
    expect(settledAnswer(view('logo'), rows, matches, true, false).cursor).toBe('logo');
    expect(settledAnswer(view('logo'), matches, rows, false, true).cursor).toBe('logo');
  });

  it('is `settled` with no filter', () => {
    expect(settledAnswer(view(null, 'gone'), rows, rows, false, false).open).toEqual(new Set(['header']));
  });
});

describe('sameRows', () => {
  it('is true only for rows that read the same', () => {
    const copy = rows.map((r) => ({ ...r }));
    expect(sameRows(rows, copy)).toBe(true);
    expect(sameRows(rows, copy.slice(1))).toBe(false);
    for (const changed of [{ name: 'x' }, { depth: 3 }, { open: false }, { tag: 'div' }, { hidden: true }, { more: 2 }])
      expect(sameRows(rows, [{ ...copy[0], ...changed } as TreeRow, ...copy.slice(1)])).toBe(false);
  });
});

describe('openToSend', () => {
  /** A chain of open rows, a > b > c, then open rows at the top, d and e. */
  const chain = [row('a', 0, true), row('b', 1, true), row('c', 2, true), row('d', 0, true), row('e', 0, true)];

  it('is every open id while they fit', () => {
    expect(openToSend(new Set(['a', 'b']), chain, 5)).toEqual(expect.arrayContaining(['a', 'b']));
  });

  it('drops the deepest, not the ancestors, when there are too many', () => {
    const sent = openToSend(new Set(['a', 'b', 'c', 'd', 'e']), chain, 4);
    expect(new Set(sent)).toEqual(new Set(['a', 'd', 'e', 'b']));
  });

  it('keeps the row just opened, and what is above it', () => {
    const sent = openToSend(new Set(['a', 'b', 'd', 'e', 'c']), chain, 3);
    expect(new Set(sent)).toEqual(new Set(['a', 'b', 'c']));
  });
});
