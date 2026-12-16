import { describe, expect, it } from 'vitest';
import { PUBLISHED_VERSION, parsePublished } from '../../src/shared/published.ts';
import type { Board } from '../../src/shell/board.ts';
import { BOARD_VERSION } from '../../src/shell/boardParse.ts';
import { withoutHiddenItems } from './hidden.ts';

const board: Board = {
  frames: [{ id: 'f_a', path: '/', device: 'Laptop', x: 0, y: 0 }],
  notes: [{ id: 'n_a', x: 0, y: 0, runs: [{ text: 'secret' }], hiddenFromAI: true }],
  connectors: [],
  headings: [{ id: 'h_a', x: -900, y: 0, text: 'Main site', sub: 'Marketing', size: 'l', align: 'right' }],
};

describe('headings on a published board', () => {
  it('are read back by the viewer, as the canvas reads them', () => {
    const file = {
      version: PUBLISHED_VERSION,
      title: 'T',
      publishedAt: '2026-01-01T00:00:00Z',
      board: { version: BOARD_VERSION, ...board },
      sources: {},
      threads: [],
      pins: [],
      ends: [],
      docs: {},
    };
    expect(parsePublished(JSON.parse(JSON.stringify(file)))?.board.headings).toEqual(board.headings);
  });

  it('stay when what is hidden from Claude is left out: a heading has no such flag', () => {
    const { board: kept, left } = withoutHiddenItems(board);
    expect(kept.headings).toEqual(board.headings);
    expect(kept.notes).toEqual([]);
    expect(left.notes).toBe(1);
  });
});
