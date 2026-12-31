import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import type { DocInfo } from '../shared/docs.ts';
import { docsWithoutCards, filterUnplaced, omittedNotice } from './unplacedDocs.ts';

const info = (slug: string, title: string): DocInfo => ({
  slug,
  title,
  about: [],
  text: '',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const bySlug = {
  plan: info('plan', 'Plan'),
  brief: info('brief', 'Checkout brief'),
  'brief-2': info('brief-2', 'Checkout brief'),
};
const board: Board = {
  frames: [],
  notes: [],
  connectors: [],
  docs: [{ id: 'd1', slug: 'plan', x: 0, y: 0, width: 360 }],
};

describe('documents with no card', () => {
  it('lists the files with no card on the board, by title, told apart by file', () => {
    expect(docsWithoutCards(bySlug, board)).toEqual([
      { slug: 'brief', title: 'Checkout brief', file: '.canvas/docs/brief.md' },
      { slug: 'brief-2', title: 'Checkout brief', file: '.canvas/docs/brief-2.md' },
    ]);
  });

  it('lists none before the board has loaded, so nothing is offered that may have a card', () => {
    expect(docsWithoutCards(bySlug, null)).toEqual([]);
  });

  it('filters by title or file name, as the outline does', () => {
    const all = docsWithoutCards(bySlug, board);
    expect(filterUnplaced(all, ' CHECKOUT ')).toHaveLength(2);
    expect(filterUnplaced(all, 'brief-2').map((d) => d.slug)).toEqual(['brief-2']);
    expect(filterUnplaced(all, '')).toBe(all);
  });
});

describe('the notice of documents left out', () => {
  it('says nothing when none is, and counts the ones that are', () => {
    expect(omittedNotice(0)).toBe('');
    expect(omittedNotice(1)).toMatch(/200 documents.*1 more document in .*isn't listed.*file is missing/);
    expect(omittedNotice(5)).toMatch(/5 more documents in .*aren't listed/);
  });
});
