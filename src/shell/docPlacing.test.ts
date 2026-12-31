import { describe, expect, it } from 'vitest';
import type { Board } from '../model/board.ts';
import { cardsToPlace } from './docPlacing.ts';

const board: Board = {
  frames: [{ id: 'f1', path: '/', device: 'Laptop', x: 0, y: 0 }],
  notes: [],
  connectors: [],
  docs: [{ id: 'd1', slug: 'carded', x: 3000, y: 3000, width: 360 }],
};

describe('cards for documents that have none', () => {
  it('places no card past as many as a board keeps, which a reload would otherwise drop', () => {
    const docs = Array.from({ length: 199 }, (_, i) => ({ id: `d${i}`, slug: `d-${i}`, x: 0, y: 0, width: 360 }));
    const full = { ...board, docs };
    const spots = cardsToPlace(
      full,
      {},
      [
        { slug: 'one', about: [] },
        { slug: 'two', about: [] },
      ],
      { x: 0, y: 0 },
    );
    expect(spots.map((s) => s.slug)).toEqual(['one']);
  });

  it('never gives a document a second card, nor one twice in the same request', () => {
    const spots = cardsToPlace(
      board,
      {},
      [
        { slug: 'carded', about: [] },
        { slug: 'plan', about: [] },
        { slug: 'plan', about: [] },
      ],
      { x: -2000, y: -2000 },
    );
    expect(spots.map((s) => s.slug)).toEqual(['plan']);
  });

  it('keeps several placed at once off each other', () => {
    const spots = cardsToPlace(
      board,
      {},
      [
        { slug: 'a', about: ['/'] },
        { slug: 'b', about: ['/'] },
      ],
      { x: 0, y: 0 },
    );
    expect(spots).toHaveLength(2);
    const [a, b] = spots;
    expect(Math.abs(a.x - b.x) >= 360 || Math.abs(a.y - b.y) >= 220).toBe(true);
    expect(a).toMatchObject({ x: 1280 + 80, y: 0 });
  });
});
