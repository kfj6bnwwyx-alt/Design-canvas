import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { boxesOverlap, noteBox } from './freeSpace.ts';
import { freeNoteSpot } from './noteSpot.ts';

const board = (notes: Board['notes'], docs: Board['docs'] = []): Board => ({ frames: [], notes, docs, connectors: [] });
const note = (id: string, x: number, y: number) => ({ id, x, y, runs: [] });

describe('freeNoteSpot', () => {
  it('is where it is wanted when nothing is there, even over a screen', () => {
    const b = { ...board([]), frames: [{ id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 }] };
    expect(freeNoteSpot(b, {}, 100, 100)).toEqual({ x: 100, y: 100 });
  });

  it('is not on top of another note, however many are made at one place', () => {
    let b = board([]);
    for (let i = 0; i < 6; i++) {
      const at = freeNoteSpot(b, {}, 100, 100);
      b = board([...b.notes, note(`n${i}`, at.x, at.y)]);
    }
    const boxes = b.notes.map((n) => noteBox(n, 120));
    for (const [i, a] of boxes.entries()) for (const c of boxes.slice(i + 1)) expect(boxesOverlap(a, c)).toBe(false);
  });

  it('keeps clear of a card, and of the room a tall note really takes', () => {
    const b = board([note('tall', 100, 100)], [{ id: 'd', x: 400, y: 100, slug: 's', width: 300 }]);
    const at = freeNoteSpot(b, { tall: 900 }, 100, 100);
    const probe = noteBox(note('', at.x, at.y), 120);
    expect(boxesOverlap(probe, noteBox(b.notes[0], 900))).toBe(false);
    expect(boxesOverlap(probe, { x: 400, y: 100, width: 300, height: 220 })).toBe(false);
  });
});
