import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { stepTo, titled } from './contextMenu.ts';
import { menuTitle } from './menuTitle.ts';

const board = {
  frames: [
    { id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 },
    { id: 'f2', path: '/__canvas/drafts/pricing', device: 'Laptop', x: 0, y: 0 },
  ],
  notes: [{ id: 'n1' }],
  connectors: [{ id: 'c1' }],
  docs: [{ id: 'd1', slug: 'plan' }],
} as unknown as Board;

describe('menuTitle', () => {
  it('names a screen by its size and page', () => {
    expect(menuTitle({ kind: 'frame', id: 'f1' }, board)).toBe('Screen · Laptop /');
  });
  it('names a note, a line and a document by its title', () => {
    expect(menuTitle({ kind: 'note', id: 'n1' }, board)).toBe('Note');
    expect(menuTitle({ kind: 'connector', id: 'c1' }, board)).toBe('Line');
    expect(menuTitle({ kind: 'doc', id: 'd1' }, board, { plan: { title: ' The plan ' } })).toBe('The plan');
    expect(menuTitle({ kind: 'doc', id: 'd1' }, board)).toBe('plan');
  });
  it('is null for what has left the board', () => {
    expect(menuTitle({ kind: 'note', id: 'gone' }, board)).toBeNull();
  });
});

describe('titled', () => {
  it('puts the title first, which no key chooses', () => {
    const entries = titled('Note', [{ kind: 'item', label: 'Delete', run: () => {} }]);
    expect(entries.map((e) => e.kind)).toEqual(['heading', 'separator', 'item']);
    expect(stepTo(entries, -1, 1)).toBe(2);
  });
  it('leaves a menu with no title as it was', () => {
    expect(titled(null, [])).toEqual([]);
  });
});
