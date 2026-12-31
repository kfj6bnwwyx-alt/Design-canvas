import { describe, expect, it } from 'vitest';
import type { Board, Connector, FrameModel, Note } from './board.ts';
import {
  copyOfFrame,
  docsOf,
  newConnector,
  newDoc,
  newNote,
  renamedVariant,
  screenOnPage,
  variantOfFrame,
  withConnector,
  withConnectorPatched,
  withDoc,
  withDocPatched,
  withDocRenamed,
  withDocSlugs,
  withFrame,
  withFrameChanged,
  withKeptHidden,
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
    const component = { id: 'src/B.tsx#B', name: 'B' };
    const option = { path: '/p', device: 'Mobile', optionOf: 'a', adds: ['icon'], component };
    expect(screenOnPage(board, {}, option)).toMatchObject({ adds: ['icon'], component });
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

describe('documents on the board', () => {
  const doc = { id: 'd', x: 0, y: 0, slug: 'brief', width: 360 };
  const base: Board = { frames: [frame('a')], notes: [], connectors: [] };

  it('adds, moves and takes off a card, with the lines attached to it', () => {
    const added = withConnector(withDoc(base, doc), line('da', { item: 'd' }, { item: 'a' }));
    expect(docsOf(added)).toEqual([doc]);
    expect(docsOf(withDocPatched(added, 'd', { x: 5, width: 400 }))[0]).toMatchObject({ x: 5, width: 400 });
    const gone = withoutItem(added, 'd');
    expect(docsOf(gone)).toEqual([]);
    expect(gone.connectors).toEqual([]);
  });

  it('reads a board saved before documents as having none, and leaves it without the field', () => {
    expect(docsOf(base)).toEqual([]);
    expect('docs' in withoutItem(base, 'a')).toBe(false);
  });

  it('makes a card at the default width for a file', () => {
    expect(newDoc(1, 2, 'brief')).toMatchObject({ x: 1, y: 2, slug: 'brief', width: 360 });
    expect(newDoc(0, 0, 'brief').id).toMatch(/^d_/);
  });
});

describe('a document renamed', () => {
  it('points every card for it at its new name, and leaves the board alone when none is', () => {
    const doc = (id: string, slug: string) => ({ id, slug, x: 0, y: 0, width: 400 });
    const board = { frames: [], notes: [], connectors: [], docs: [doc('d1', 'untitled'), doc('d2', 'other')] } as Board;
    const renamed = withDocRenamed(board, 'untitled', 'pricing-brief');
    expect(renamed.docs?.map((d) => d.slug)).toEqual(['pricing-brief', 'other']);
    expect(renamed.docs?.[1]).toBe(board.docs?.[1]);
    expect(withDocRenamed(board, 'missing', 'x')).toBe(board);
  });

  it('hides again and puts back what the server kept hidden from a tab that missed a save', () => {
    const doc = (id: string, slug: string) => ({ id, slug, x: 0, y: 0, width: 400 });
    const board = {
      frames: [frame('a')],
      notes: [{ id: 'n1', x: 0, y: 0, runs: [] }],
      connectors: [],
      docs: [doc('d1', 'brief')],
    } as Board;
    const kept = withKeptHidden(board, {
      hidden: ['d1', 'n1'],
      docs: [{ ...doc('d2', 'secret'), hiddenFromAI: true }, { id: 'bad' }],
      notes: [],
    });
    expect(kept.docs?.map((d) => [d.id, d.hiddenFromAI])).toEqual([
      ['d1', true],
      ['d2', true],
    ]);
    expect(kept.notes[0].hiddenFromAI).toBe(true);
    expect(withKeptHidden(board, { hidden: [], docs: [], notes: [] })).toBe(board);
  });

  it('puts back the lines that were attached to a hidden card it puts back', () => {
    const secret = { id: 'd2', slug: 'secret', x: 0, y: 0, width: 400, hiddenFromAI: true };
    const line = { id: 'c1', from: { item: 'd2' }, to: { item: 'a' }, arrow: 'end', dash: false };
    const board = { frames: [frame('a')], notes: [], connectors: [], docs: [] } as unknown as Board;
    const kept = withKeptHidden(board, { hidden: [], docs: [secret], notes: [], connectors: [line] });
    expect(kept.connectors.map((c) => c.id)).toEqual(['c1']);
  });

  it('shows the names the server kept for cards, by id, ignoring what is not a name', () => {
    const doc = (id: string, slug: string) => ({ id, slug, x: 0, y: 0, width: 400 });
    const board = { frames: [], notes: [], connectors: [], docs: [doc('d1', 'brief'), doc('d2', 'other')] } as Board;
    const kept = withDocSlugs(board, { d1: 'brief-v2', d2: '../x', d9: 'nope' });
    expect(kept.docs?.map((d) => d.slug)).toEqual(['brief-v2', 'other']);
    expect(withDocSlugs(board, {})).toBe(board);
  });

  it('takes off a stale card already showing the new name, with its lines, so no two cards share a file', () => {
    const doc = (id: string, slug: string) => ({ id, slug, x: 0, y: 0, width: 400 });
    const board = {
      frames: [frame('a')],
      notes: [],
      connectors: [line('l', { item: 'd2' }, { item: 'a' })],
      docs: [doc('d1', 'untitled'), doc('d2', 'plan')],
    } as Board;
    const renamed = withDocRenamed(board, 'untitled', 'plan');
    expect(renamed.docs?.map((d) => [d.id, d.slug])).toEqual([['d1', 'plan']]);
    expect(renamed.connectors).toEqual([]);
  });
});
