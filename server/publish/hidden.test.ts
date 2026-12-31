import { describe, expect, it } from 'vitest';
import type { Board } from '../../src/model/board.ts';
import { describeLeftOut, withoutHidden, withoutHiddenItems } from './hidden.ts';
import type { ProjectBoard } from './read.ts';

const board: Board = {
  frames: [{ id: 'f_a', path: '/', device: 'Laptop', x: 0, y: 0 }],
  notes: [
    { id: 'n_open', x: 0, y: 0, runs: [] },
    { id: 'n_secret', x: 0, y: 0, runs: [], hiddenFromAI: true },
  ],
  docs: [
    { id: 'd_open', x: 0, y: 0, slug: 'open', width: 360 },
    { id: 'd_secret', x: 0, y: 0, slug: 'secret', width: 360, hiddenFromAI: true },
    // A second card for a hidden document, itself not marked: it goes too.
    { id: 'd_secret2', x: 0, y: 0, slug: 'secret', width: 360 },
  ],
  connectors: [
    { id: 'c_keep', from: { item: 'f_a' }, to: { item: 'n_open' }, arrow: 'end', dash: false },
    { id: 'c_note', from: { item: 'f_a' }, to: { item: 'n_secret' }, arrow: 'end', dash: false },
    { id: 'c_doc', from: { item: 'd_secret2' }, to: { item: 'f_a' }, arrow: 'end', dash: false },
    { id: 'c_free', from: { x: 0, y: 0 }, to: { x: 5, y: 5 }, arrow: 'none', dash: false },
  ],
};

describe('withoutHiddenItems', () => {
  it('takes out hidden notes, hidden documents with every card for them, and the lines on any of them', () => {
    const { board: out, left } = withoutHiddenItems(board);
    expect(out.notes.map((n) => n.id)).toEqual(['n_open']);
    expect(out.docs?.map((d) => d.id)).toEqual(['d_open']);
    expect(out.connectors.map((c) => c.id)).toEqual(['c_keep', 'c_free']);
    expect(left).toEqual({ notes: 1, docs: 1, lines: 2 });
  });

  it('changes nothing on a board with nothing hidden', () => {
    const plain: Board = { ...board, notes: [board.notes[0]], docs: [], connectors: [] };
    expect(withoutHiddenItems(plain)).toEqual({ board: plain, left: { notes: 0, docs: 0, lines: 0 } });
  });
});

describe('withoutHidden', () => {
  it('drops the text of a document it left out', () => {
    const project: ProjectBoard = {
      board,
      threads: [],
      drafts: new Map(),
      docs: new Map([
        ['open', 'Open'],
        ['secret', 'Secret'],
      ]),
      leaveOut: [],
      notices: [],
    };
    expect([...withoutHidden(project).project.docs.keys()]).toEqual(['open']);
  });
});

describe('comments on a hidden document', () => {
  it('leave with it, and those on a shown one stay', () => {
    const on = (slug: string) => ({ id: `t_${slug}`, anchor: { kind: 'doc' as const, slug } });
    const hidden = board.docs?.find((d) => d.hiddenFromAI)?.slug ?? '';
    const open = board.docs?.find((d) => !d.hiddenFromAI && d.slug !== hidden)?.slug ?? '';
    const project = { board, docs: new Map(), threads: [on(hidden), on(open)] } as never;
    expect(withoutHidden(project).project.threads.map((t) => t.id)).toEqual([`t_${open}`]);
  });
});

describe('describeLeftOut', () => {
  it('says what went, or that nothing did', () => {
    expect(describeLeftOut({ notes: 1, docs: 2, lines: 0 })).toBe(
      "Left out, as they're hidden from Claude: 1 note, 2 documents.",
    );
    expect(describeLeftOut({ notes: 0, docs: 0, lines: 0 })).toContain('nothing was left out');
  });
});
