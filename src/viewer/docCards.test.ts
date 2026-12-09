import { describe, expect, it } from 'vitest';
import type { Board } from '../shell/board.ts';
import { boundsOf } from '../shell/boardLayout.ts';
import { connectorLine } from '../shell/connectors.ts';
import { DOC_HEIGHT } from '../shell/shapes.ts';
import { docParts, docPreview } from './docCards.ts';

const board: Board = {
  frames: [{ id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 }],
  notes: [],
  docs: [{ id: 'd_one', x: 2000, y: 0, slug: 'brief', width: 400 }],
  connectors: [{ id: 'c_one', from: { item: 'f_one' }, to: { item: 'd_one' }, arrow: 'end', dash: false }],
};

describe('the shell’s line and bounds code on a published board', () => {
  it('lets a line end at a card’s side, at its measured height', () => {
    const line = connectorLine(board, board.connectors[0], {}, { d_one: 300 });
    expect(line?.b).toEqual({ x: 2000, y: 150 });
  });

  it('takes a card into the board’s bounds, at a guessed height before it’s measured', () => {
    const box = boundsOf(board, {});
    expect(box?.x).toBe(0);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBe(2400);
    expect(box?.height).toBeGreaterThanOrEqual(DOC_HEIGHT);
  });
});

describe('what a card and the reader show', () => {
  const doc = (text: string, title = 'Brief') => ({ title, about: [], text });

  it('drops a first heading that only says the title again', () => {
    expect(docParts(doc('---\ntitle: Brief\n---\n\n# Brief\n\nWhy.'))).toEqual({ title: 'Brief', body: '\nWhy.' });
    expect(docParts(doc('# Other\n\nWhy.')).body).toBe('# Other\n\nWhy.');
  });

  it('previews the start of a long document, cut at a line', () => {
    const text = `${'a'.repeat(50)}\n${'b'.repeat(50)}\n${'c'.repeat(50)}`;
    expect(docPreview(doc(text), 120)).toBe(`${'a'.repeat(50)}\n${'b'.repeat(50)}`);
    expect(docPreview(doc('Short.'), 120)).toBe('Short.');
    expect(docPreview(doc('x'.repeat(300)), 120)).toHaveLength(120);
  });
});
