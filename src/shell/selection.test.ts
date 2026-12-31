import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { frameOfSelection, selectionBox, stillDrawn } from './selection.ts';

const board: Board = {
  frames: [{ id: 'f', path: '/', device: 'Laptop', x: 100, y: 200 }],
  notes: [{ id: 'n', x: 5, y: 6, runs: [] }],
  connectors: [{ id: 'c', from: { item: 'f' }, to: { item: 'n' }, arrow: 'end', dash: false }],
} as Board;

describe('frameOfSelection', () => {
  it('is the screen, or the one an element is in; nothing for anything else', () => {
    expect(frameOfSelection({ kind: 'frame', id: 'f' })).toBe('f');
    expect(frameOfSelection({ kind: 'element', frameId: 'g', el: {} as ElementSnapshot })).toBe('g');
    expect(frameOfSelection({ kind: 'note', id: 'n' })).toBeNull();
    expect(frameOfSelection(null)).toBeNull();
  });
});

describe('selectionBox', () => {
  it('places an element by its screen', () => {
    const el = { rect: { x: 10, y: 20, width: 30, height: 40 } } as ElementSnapshot;
    expect(selectionBox({ kind: 'element', frameId: 'f', el }, board, {})).toEqual({
      x: 110,
      y: 220,
      width: 30,
      height: 40,
    });
  });

  it('includes a screen label, at the size it is drawn', () => {
    const sizes = { f: { width: 500, height: 600 } };
    expect(selectionBox({ kind: 'frame', id: 'f' }, board, sizes)).toEqual({
      x: 100,
      y: 200 - LABEL_SPACE,
      width: 500,
      height: 600 + LABEL_SPACE,
    });
  });

  it('has nothing for no selection, or something gone', () => {
    expect(selectionBox(null, board, {})).toBeNull();
    expect(selectionBox({ kind: 'frame', id: 'nope' }, board, {})).toBeNull();
    expect(selectionBox({ kind: 'note', id: 'nope' }, board, {})).toBeNull();
  });
});

describe('stillDrawn', () => {
  const hidden = { ...board, notes: [], connectors: [] };

  it('lets go of a hidden note or line', () => {
    expect(stillDrawn({ kind: 'note', id: 'n' }, board, {})).toBe(true);
    expect(stillDrawn({ kind: 'note', id: 'n' }, hidden, {})).toBe(false);
    expect(stillDrawn({ kind: 'connector', id: 'c' }, hidden, {})).toBe(false);
  });

  it('keeps screens, elements and nothing, which are never hidden', () => {
    expect(stillDrawn({ kind: 'frame', id: 'f' }, hidden, {})).toBe(true);
    expect(stillDrawn(null, hidden, {})).toBe(true);
  });
});

describe('a selected document card', () => {
  const withDoc = { ...board, docs: [{ id: 'd', x: 10, y: 20, slug: 'brief', width: 300 }] };

  it('has a box to zoom to', () => {
    expect(selectionBox({ kind: 'doc', id: 'd' }, withDoc, {})).toMatchObject({ x: 10, y: 20, width: 300 });
    expect(selectionBox({ kind: 'doc', id: 'gone' }, withDoc, {})).toBeNull();
  });

  it('is let go when its layer is hidden', () => {
    expect(stillDrawn({ kind: 'doc', id: 'd' }, withDoc, {})).toBe(true);
    expect(stillDrawn({ kind: 'doc', id: 'd' }, { ...withDoc, docs: [] }, {})).toBe(false);
  });
});
