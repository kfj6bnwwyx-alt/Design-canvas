import { describe, expect, it } from 'vitest';
import type { Board, Connector, FrameModel, Note } from './board.ts';
import {
  copyOfFrame,
  newConnector,
  newNote,
  renamedVariant,
  screenOnPage,
  variantOfFrame,
  withConnector,
  withConnectorPatched,
  withFrame,
  withFrameChanged,
  withNote,
  withNotePatched,
  withoutFrames,
  withoutItem,
} from './boardChanges.ts';

const frame = (id: string, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Mobile',
  x: 0,
  y: 0,
  ...more,
});
const note: Note = { id: 'n', x: 0, y: 0, runs: [] };
const line = (id: string, from: Connector['from'], to: Connector['to']): Connector => ({
  id,
  from,
  to,
  arrow: 'end',
  dash: false,
});
const board: Board = {
  frames: [frame('a'), frame('b')],
  notes: [note],
  connectors: [
    line('ab', { item: 'a' }, { item: 'b' }),
    line('nb', { item: 'n', side: 'left' }, { item: 'b' }),
    line('free', { x: 1, y: 2 }, { x: 3, y: 4 }),
  ],
};
const lines = (b: Board) => b.connectors.map((c) => c.id);

describe('changing what is on the board', () => {
  it("changes one screen and keeps the others the same objects, so they needn't redraw", () => {
    const next = withFrameChanged(board, 'a', (f) => ({ ...f, x: 9 }));
    expect(next.frames[0].x).toBe(9);
    expect(next.frames[1]).toBe(board.frames[1]);
  });

  it('patches a note and a line', () => {
    expect(withNotePatched(board, 'n', { x: 5 }).notes[0].x).toBe(5);
    expect(withConnectorPatched(board, 'free', { dash: true }).connectors[2].dash).toBe(true);
    expect(withConnectorPatched(board, 'free', { dash: true }).connectors[0]).toBe(board.connectors[0]);
  });

  it('adds to the end', () => {
    expect(withFrame(board, frame('c')).frames.map((f) => f.id)).toEqual(['a', 'b', 'c']);
    expect(withNote(board, { ...note, id: 'm' }).notes.map((n) => n.id)).toEqual(['n', 'm']);
    expect(lines(withConnector(board, line('x', { x: 0, y: 0 }, { x: 1, y: 1 })))).toEqual(['ab', 'nb', 'free', 'x']);
  });
});

describe('removing', () => {
  it('takes a screen and the lines attached to it', () => {
    const next = withoutItem(board, 'a');
    expect(next.frames.map((f) => f.id)).toEqual(['b']);
    expect(lines(next)).toEqual(['nb', 'free']);
  });

  it('takes a note and its lines, and a line on its own', () => {
    expect(lines(withoutItem(board, 'n'))).toEqual(['ab', 'free']);
    expect(lines(withoutItem(board, 'free'))).toEqual(['ab', 'nb']);
  });

  it('takes several screens at once, leaving notes', () => {
    const next = withoutFrames(board, ['a', 'b']);
    expect(next.frames).toEqual([]);
    expect(next.notes).toEqual([note]);
    expect(lines(next)).toEqual(['free']);
  });
});

describe('new things', () => {
  it('copies a screen, with its own height if it has one', () => {
    const copy = copyOfFrame(board, frame('a', { path: '/x', height: 500 }), {});
    expect(copy).toMatchObject({ path: '/x', device: 'Mobile', height: 500 });
    expect(copy.id).not.toBe('a');
    expect(copyOfFrame(board, frame('a'), {}).height).toBeUndefined();
  });

  it('names a variant, or takes the next free name, within the limit', () => {
    const named = variantOfFrame(board, board.frames[0], {}, 'x'.repeat(100));
    expect(named.variant?.name).toHaveLength(60);
    expect(named.variant?.of).toBe('a');
    expect(variantOfFrame(board, board.frames[0], {}).variant?.name).toBe('Variant A');
  });

  it('places a screen on any page, with only the fields it was given', () => {
    const plain = screenOnPage(board, {}, { path: '/p', device: 'Mobile' });
    expect(plain.path).toBe('/p');
    expect(plain).not.toHaveProperty('name');
    expect(plain).not.toHaveProperty('optionOf');
    expect(screenOnPage(board, {}, { path: '/p', device: 'Mobile', name: 'P', optionOf: 'a' })).toMatchObject({
      name: 'P',
      optionOf: 'a',
    });
  });

  it('renames only a variant', () => {
    const plain = frame('a');
    expect(renamedVariant(plain, 'x')).toBe(plain);
    expect(renamedVariant(frame('a', { variant: { name: 'A', of: 'b' } }), 'x').variant).toEqual({
      name: 'x',
      of: 'b',
    });
  });

  it('starts notes empty and lines with an arrow at the end', () => {
    expect(newNote(1, 2)).toMatchObject({ x: 1, y: 2, runs: [] });
    expect(newConnector({ x: 0, y: 0 }, { item: 'a' })).toMatchObject({ arrow: 'end', dash: false, to: { item: 'a' } });
  });
});
