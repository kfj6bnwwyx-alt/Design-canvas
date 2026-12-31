import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { DEFAULT_DEVICE } from '../model/viewport.ts';
import { boardNotes } from './boardNotes.ts';

const board: Board = {
  frames: [{ id: 'f', path: '/', device: DEFAULT_DEVICE.name, x: 1000, y: 0 }],
  notes: [
    { id: 's', x: 0, y: 0, runs: [{ text: 'Too ' }, { text: 'tight', bold: true }] },
    { id: 'n', x: 0, y: 500, runs: [] },
  ],
  connectors: [],
};

describe('boardNotes', () => {
  const names = [{ name: 'Home · / · Laptop', kind: 'screen' as const, page: '/', device: 'Laptop', frameId: 'f' }];

  it('describes notes with bold marked, and lines by what they attach to', () => {
    const out = boardNotes(
      {
        ...board,
        connectors: [
          {
            id: 'c',
            from: { item: 's', side: 'right' },
            to: { item: 'f', side: 'left' },
            arrow: 'end',
            dash: false,
            label: 'see',
          },
          { id: 'd', from: { x: 1, y: 2 }, to: { item: 'n' }, arrow: 'none', dash: true },
        ],
      },
      names,
      {},
    );
    expect(out.notes[0]).toEqual({ id: 's', text: 'Too **tight**' });
    expect(out.lines).toEqual([
      {
        id: 'c',
        from: { note: 's', side: 'right' },
        to: { screen: 'Home · / · Laptop', page: '/', side: 'left' },
        arrow: 'end',
        label: 'see',
      },
      { id: 'd', from: { point: { x: 1, y: 2 } }, to: { note: 'n' }, arrow: 'none' },
    ]);
  });

  it('says which element of a screen a line starts at', () => {
    const element = { page: '/', selector: 'main > button', text: 'Book', html: '<button>Book</button>' };
    const out = boardNotes(
      {
        ...board,
        connectors: [{ id: 'c', from: { item: 'f', element }, to: { item: 's' }, arrow: 'end', dash: false }],
      },
      names,
      {},
    );
    expect(out.lines[0].from).toEqual({
      screen: 'Home · / · Laptop',
      page: '/',
      element: { selector: 'main > button', text: 'Book' },
    });
  });

  it('leaves out a note hidden from AI and the lines attached to it, labels included', () => {
    const out = boardNotes(
      {
        ...board,
        notes: board.notes.map((n) => (n.id === 's' ? { ...n, hiddenFromAI: true } : n)),
        connectors: [
          { id: 'c', from: { item: 's' }, to: { item: 'f' }, arrow: 'end', dash: false, label: 'private' },
          { id: 'd', from: { item: 'f' }, to: { item: 's' }, arrow: 'end', dash: false },
          { id: 'e', from: { item: 'n' }, to: { item: 'f' }, arrow: 'end', dash: false },
        ],
      },
      names,
      {},
    );
    expect(out.notes.map((n) => n.id)).toEqual(['n']);
    expect(out.lines.map((l) => l.id)).toEqual(['e']);
    expect(JSON.stringify(out)).not.toMatch(/private|tight/);
  });

  it('says which screen a note is laid over', () => {
    const over = { ...board, notes: [{ id: 'o', x: 1100, y: 100, runs: [] }] };
    expect(boardNotes(over, names, {}).notes[0].over).toEqual({ screen: 'Home · / · Laptop', page: '/' });
  });

  it('goes by how tall a screen is drawn, which for one following a long page is more than its device', () => {
    const low = { ...board, notes: [{ id: 'o', x: 1100, y: 3000, runs: [] }] };
    expect(boardNotes(low, names, {}).notes[0].over).toBeUndefined();
    const fitted = { f: { width: 1280, height: 4000 } };
    expect(boardNotes(low, names, fitted).notes[0].over).toEqual({ screen: 'Home · / · Laptop', page: '/' });
  });
  it('names documents by title, says which screen one sits over, and joins lines to them by slug', () => {
    const out = boardNotes(
      {
        ...board,
        docs: [
          { id: 'd', x: 1100, y: 100, slug: 'brief', width: 360 },
          { id: 'e', x: 0, y: 2000, slug: 'untitled', width: 360 },
        ],
        connectors: [{ id: 'c', from: { item: 'd', side: 'left' }, to: { item: 'f' }, arrow: 'end', dash: false }],
      },
      names,
      {},
      { brief: 'Checkout brief' },
    );
    expect(out.docs).toEqual([
      { id: 'd', slug: 'brief', title: 'Checkout brief', over: { screen: 'Home · / · Laptop', page: '/' } },
      { id: 'e', slug: 'untitled', title: 'untitled' },
    ]);
    expect(out.lines[0].from).toEqual({ doc: 'brief', side: 'left' });
  });

  it('leaves out a document hidden from AI and the lines attached to it', () => {
    const out = boardNotes(
      {
        ...board,
        docs: [{ id: 'd', x: 0, y: 0, slug: 'private-plan', width: 360, hiddenFromAI: true }],
        connectors: [{ id: 'c', from: { item: 'd' }, to: { item: 'f' }, arrow: 'end', dash: false, label: 'secret' }],
      },
      names,
      {},
      { 'private-plan': 'Private plan' },
    );
    expect(out.docs).toEqual([]);
    expect(out.lines).toEqual([]);
    expect(JSON.stringify(out)).not.toMatch(/private|secret/i);
  });

  it('leaves out a document if any of its cards is hidden, with the lines on every card for it', () => {
    const out = boardNotes(
      {
        ...board,
        docs: [
          { id: 'd1', x: 0, y: 0, slug: 'private-plan', width: 360 },
          { id: 'd2', x: 0, y: 0, slug: 'private-plan', width: 360, hiddenFromAI: true },
        ],
        connectors: [{ id: 'c', from: { item: 'd1' }, to: { item: 'f' }, arrow: 'end', dash: false }],
      },
      names,
      {},
    );
    expect(out.docs).toEqual([]);
    expect(out.lines).toEqual([]);
  });
});
