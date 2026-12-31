import { describe, expect, it, vi } from 'vitest';
import { NO_CLOCK_LIMIT } from '../../scripts/cpuTime.ts';
import type { Board } from '../model/board.ts';
import { boxesOverlap, noteBox } from '../model/freeSpace.ts';
import { freeNoteSpot } from './noteSpot.ts';

// CPU-bound with nothing to wait for: the clock's limit would only fail it on a busy machine (see NO_CLOCK_LIMIT).
vi.setConfig({ testTimeout: NO_CLOCK_LIMIT });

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

  it('gives 200 notes made at one place 200 spots, none on another', () => {
    let b = board([]);
    for (let i = 0; i < 200; i++) {
      const at = freeNoteSpot(b, {}, 100, 100);
      b = board([...b.notes, note(`n${i}`, at.x, at.y)]);
    }
    expect(new Set(b.notes.map((n) => `${n.x},${n.y}`)).size).toBe(200);
    const boxes = b.notes.map((n) => noteBox(n, 120));
    for (const [i, a] of boxes.entries()) for (const c of boxes.slice(i + 1)) expect(boxesOverlap(a, c)).toBe(false);
  });

  it('puts the notes that fit in sight when zoomed in, then goes outside it, still clear', () => {
    // Zoom 2: a 2000 x 1400 clear viewport is 1000 x 700 of the board.
    const view = { area: { x: 0, y: 0, width: 1000, height: 700 }, z: 2 };
    let b = board([]);
    const spots: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 12; i++) {
      const at = freeNoteSpot(b, {}, 380, 290, view);
      spots.push(at);
      b = board([...b.notes, note(`n${i}`, at.x, at.y)]);
    }
    const inSight = (at: { x: number; y: number }) => {
      const box = noteBox(note('', at.x, at.y), 120);
      return box.x >= 0 && box.y >= 0 && box.x + box.width <= 1000 && box.y + box.height <= 700;
    };
    // The first ones fit, and they all come before any that don't.
    expect(spots.slice(0, 3).every(inSight)).toBe(true);
    const firstOut = spots.findIndex((at) => !inSight(at));
    expect(firstOut).toBeGreaterThanOrEqual(3);
    expect(spots.slice(firstOut).every((at) => !inSight(at))).toBe(true);
    const boxes = b.notes.map((n) => noteBox(n, 120));
    for (const [i, a] of boxes.entries()) for (const c of boxes.slice(i + 1)) expect(boxesOverlap(a, c)).toBe(false);
  });

  it('takes steps the same size on screen at any zoom, so a note is not stepped a pixel at a time', () => {
    const b = board([note('a', 100, 100)]);
    const zoomed = freeNoteSpot(b, {}, 100, 100, { area: { x: -2000, y: -2000, width: 4000, height: 4000 }, z: 4 });
    const out = freeNoteSpot(b, {}, 100, 100, { area: { x: -20000, y: -20000, width: 40000, height: 40000 }, z: 0.1 });
    for (const at of [zoomed, out])
      expect(boxesOverlap(noteBox(note('', at.x, at.y), 120), noteBox(b.notes[0], 120))).toBe(false);
  });
});
