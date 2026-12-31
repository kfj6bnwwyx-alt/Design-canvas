import { describe, expect, it } from 'vitest';
import type { Board, FrameModel } from '../model/board.ts';
import { MAX_COORD } from '../model/boardParse.ts';
import { drawnFrame, OFF_BOARD, whyNotHere } from './drawnLanding.ts';
import { FULL_BOARD } from './duplicates.ts';

const frame = (id: string, x: number, y: number, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Mobile',
  x,
  y,
  ...more,
});
const board = (more: Partial<Board> = {}): Board => ({ frames: [], notes: [], connectors: [], ...more });
const box = (x: number, y: number, width = 390, height = 300) => ({ x, y, width, height });

describe('whyNotHere', () => {
  it('takes open canvas', () => {
    expect(whyNotHere(board({ frames: [frame('a', 0, 0)] }), {}, {}, box(1000, 0))).toBeNull();
  });

  it('names the screen it would cover', () => {
    const b = board({ frames: [frame('a', 0, 0, { name: 'Checkout' })] });
    expect(whyNotHere(b, {}, {}, box(100, 100))).toBe('Over Checkout');
  });

  it('counts the room a screen’s name takes above it, its own and the other’s', () => {
    const b = board({ frames: [frame('a', 0, 1000)] });
    // Ends 20 above the other screen's top, where that screen's name is.
    expect(whyNotHere(b, {}, {}, box(0, 1000 - 320))).toBe('Over Mobile');
    expect(whyNotHere(b, {}, {}, box(0, 1000 - 340))).toBeNull();
    // Below it: the new screen's own name needs the room.
    expect(whyNotHere(b, {}, {}, box(0, 1000 + 844 + 20))).toBe('Over Mobile');
    expect(whyNotHere(b, {}, {}, box(0, 1000 + 844 + 30))).toBeNull();
  });

  it('counts a screen at the size it is drawn', () => {
    const b = board({ frames: [frame('a', 0, 0)] });
    expect(whyNotHere(b, {}, {}, box(0, 1500))).toBeNull();
    expect(whyNotHere(b, { a: { width: 390, height: 2000 } }, {}, box(0, 1500))).toBe('Over Mobile');
  });

  it('names a note, a document and a heading', () => {
    const note = board({ notes: [{ id: 'n', x: 0, y: 0, runs: [] }] });
    expect(whyNotHere(note, {}, {}, box(100, 50))).toBe('Over a note');
    const doc = board({ docs: [{ id: 'd', x: 0, y: 0, slug: 'brief', width: 360 }] });
    expect(whyNotHere(doc, {}, {}, box(100, 50))).toBe('Over a document');
    const heading = board({ headings: [{ id: 'h', x: 0, y: 0, text: 'Checkout flow', size: 'l' }] });
    expect(whyNotHere(heading, {}, {}, box(0, 0))).toBe('Over the heading “Checkout flow”');
  });

  it('refuses a box past the end of the board', () => {
    expect(whyNotHere(board(), {}, {}, box(MAX_COORD - 100, 0))).toBe(OFF_BOARD);
    expect(whyNotHere(board(), {}, {}, box(0, -MAX_COORD - 1))).toBe(OFF_BOARD);
  });

  it('refuses a screen more than the board holds', () => {
    const b = board({ frames: Array.from({ length: 50 }, (_, i) => frame(`f${i}`, i * 500, 0)) });
    expect(whyNotHere(b, {}, {}, box(0, 5000))).toBe(FULL_BOARD);
  });
});

describe('drawnFrame', () => {
  it('makes a screen where it was drawn, with its free height and its name', () => {
    const made = drawnFrame({ box: box(10, 20), device: 'Mobile', height: 300 }, '/pricing', 'Pricing');
    expect(made).toEqual({
      id: expect.stringMatching(/^f_/),
      path: '/pricing',
      device: 'Mobile',
      x: 10,
      y: 20,
      height: 300,
      name: 'Pricing',
    });
  });

  it('leaves the height to the page when it has the device’s', () => {
    const made = drawnFrame({ box: box(0, 0, 390, 844), device: 'Mobile' }, '/');
    expect(made).not.toHaveProperty('height');
    expect(made).not.toHaveProperty('name');
  });
});
