import { describe, expect, it } from 'vitest';
import type { TreeRow } from '../shared/elementTree.ts';
import { cursorIn, type LayersKey, layersKeyStep } from './layersKeys.ts';

const row = (id: string, depth = 0): TreeRow => ({ id, depth, kind: 'box', name: id, open: null });
const rows = [row('a'), row('b')];
const press = (key: string, more: Partial<LayersKey> = {}): LayersKey => ({
  key,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  ...more,
});

describe('layersKeyStep', () => {
  it('keeps what deletes, everywhere but the filter, which edits its own text', () => {
    for (const key of ['Backspace', 'Delete']) {
      expect(layersKeyStep(press(key), 'tree', rows, 'a')).toEqual({ kind: 'keep' });
      expect(layersKeyStep(press(key), 'other', rows, 'a')).toEqual({ kind: 'keep' });
      expect(layersKeyStep(press(key), 'field', rows, 'a')).toEqual({ kind: 'none' });
    }
  });

  it('sends a letter in the tree or on a button to the filter', () => {
    expect(layersKeyStep(press('r'), 'tree', rows, 'a')).toEqual({ kind: 'to-filter' });
    expect(layersKeyStep(press('o'), 'other', rows, 'a')).toEqual({ kind: 'to-filter' });
    expect(layersKeyStep(press('r'), 'field', rows, 'a')).toEqual({ kind: 'none' });
  });

  it('leaves a letter to the board where there is no filter to type it in, and still keeps what deletes', () => {
    expect(layersKeyStep(press('o'), 'other', [], null, 'board')).toEqual({ kind: 'none' });
    for (const key of ['Backspace', 'Delete'])
      expect(layersKeyStep(press(key), 'other', [], null, 'board')).toEqual({ kind: 'keep' });
    expect(layersKeyStep(press('Enter'), 'other', [], null, 'board')).toEqual({ kind: 'press' });
  });

  it('keeps a letter from the board on the tab the focus was moved to from the filter', () => {
    for (const key of ['r', 'H'])
      expect(layersKeyStep(press(key), 'other', [], null, 'held')).toEqual({ kind: 'keep' });
    expect(layersKeyStep(press('Escape'), 'other', [], null, 'held')).toEqual({ kind: 'close' });
    expect(layersKeyStep(press('Tab'), 'other', [], null, 'held')).toEqual({ kind: 'none' });
    expect(layersKeyStep(press('=', { metaKey: true }), 'other', [], null, 'held')).toEqual({ kind: 'none' });
  });

  it('closes on Escape, goes down from the filter, and leaves ⌘ keys and Tab', () => {
    expect(layersKeyStep(press('Escape'), 'field', rows, null)).toEqual({ kind: 'close' });
    expect(layersKeyStep(press('ArrowDown'), 'field', rows, null)).toEqual({ kind: 'into-tree' });
    expect(layersKeyStep(press('=', { metaKey: true }), 'tree', rows, 'a')).toEqual({ kind: 'none' });
    expect(layersKeyStep(press('Tab'), 'tree', rows, 'a')).toEqual({ kind: 'none' });
  });

  it('moves and picks in the tree, keeping a key with nowhere to go, and leaves a button its press', () => {
    expect(layersKeyStep(press('ArrowDown'), 'tree', rows, 'a')).toEqual({ kind: 'move', to: 'b' });
    expect(layersKeyStep(press('Enter'), 'tree', rows, 'b')).toEqual({ kind: 'pick', id: 'b' });
    expect(layersKeyStep(press('ArrowLeft'), 'tree', rows, 'a')).toEqual({ kind: 'keep' });
    expect(layersKeyStep(press('Enter'), 'other', rows, 'a')).toEqual({ kind: 'press' });
  });
});

describe('cursorIn', () => {
  it('is the cursor, else the selected row, else the first', () => {
    expect(cursorIn(rows, 'b', 'a')).toBe('b');
    expect(cursorIn(rows, 'gone', 'b')).toBe('b');
    expect(cursorIn(rows, null, 'gone')).toBe('a');
    expect(cursorIn([], 'a', 'a')).toBeNull();
  });
});
