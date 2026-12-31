import { describe, expect, it } from 'vitest';
import { movedOnBoard } from '../shell/itemDrag.ts';
import type { Board } from './board.ts';
import { headingsOf, newHeading, withHeading, withHeadingPatched, withoutItem } from './boardChanges.ts';
import { BOARD_VERSION, boardText, MAX_HEADINGS, parseBoard } from './boardParse.ts';
import { withChangeCarried } from './carriedChange.ts';
import {
  headingBox,
  headingBoxAt,
  headingFont,
  MAX_HEADING_SUB,
  MAX_HEADING_TEXT,
  oneLine,
  SUB_FLOOR,
  subFont,
} from './headings.ts';

const frame = { id: 'f_one', path: '/', device: 'Desktop', x: 0, y: 0 };
const read = (headings: unknown[], more: object = {}) =>
  parseBoard({ version: BOARD_VERSION, frames: [frame], notes: [], connectors: [], headings, ...more });
const base: Board = { frames: [{ ...frame }], notes: [], connectors: [] };

describe('heading type sizes', () => {
  it('is its own size while that is more than the floor, and the floor from the zoom where it is not', () => {
    expect(headingFont('m', 1)).toBe(72);
    expect(headingFont('m', 0.3)).toBeCloseTo(72);
    expect(headingFont('m', 0.03) * 0.03).toBeCloseTo(20);
    expect(headingFont('s', 0.01) * 0.01).toBeCloseTo(14);
  });

  it('keeps the second line at its floor on screen', () => {
    expect(subFont('l', 0.01) * 0.01).toBeGreaterThanOrEqual(SUB_FLOOR - 1e-9);
    expect(subFont('s', 0.5) * 0.5).toBeGreaterThanOrEqual(SUB_FLOOR - 1e-9);
    expect(subFont('l', 1)).toBeLessThan(headingFont('l', 1));
  });
});

describe('oneLine', () => {
  it('makes line breaks and runs of space one space and cuts to the limit', () => {
    expect(oneLine('  Main\n\n site\t ', 80)).toBe('Main site');
    expect(oneLine('x'.repeat(200), MAX_HEADING_TEXT)).toHaveLength(MAX_HEADING_TEXT);
    expect(oneLine(7, 80)).toBe('');
  });
});

describe('headingBox', () => {
  it('grows to the right of its point, or to the left of it when it ends there', () => {
    const left = headingBox({ x: 0, y: 0, text: 'Main site', size: 'm' });
    const right = headingBox({ x: 1000, y: 0, text: 'Main site', size: 'm', align: 'right' });
    expect(left.x).toBe(0);
    expect(right.x + right.width).toBe(1000);
    expect(left.width).toBe(right.width);
  });

  it('is taller with a second line', () => {
    const one = headingBox({ x: 0, y: 0, text: 'A', size: 'm' });
    const two = headingBox({ x: 0, y: 0, text: 'A', sub: 'b', size: 'm' });
    expect(two.height).toBeGreaterThan(one.height);
  });
});

describe('parseBoard headings', () => {
  it('reads a heading and drops what is wrong with one', () => {
    const board = read([
      { id: 'h_ok', x: 5, y: 6, text: ' Main\nsite ', sub: 'the marketing pages', size: 'l', align: 'right' },
      { id: 'h_size', x: 0, y: 0, text: 'Odd size', size: 'huge', align: 'up' },
      { id: 'h_empty', x: 0, y: 0, text: '  ' },
      { id: 'h_far', x: 9e9, y: 0, text: 'Far' },
      { id: 'bad id', x: 0, y: 0, text: 'No' },
      { id: 'f_one', x: 0, y: 0, text: 'Takes a screen id' },
      'nothing',
    ]);
    expect(board?.headings).toEqual([
      { id: 'h_ok', x: 5, y: 6, text: 'Main site', sub: 'the marketing pages', size: 'l', align: 'right' },
      { id: 'h_size', x: 0, y: 0, text: 'Odd size', size: 'm' },
    ]);
  });

  it('bounds the text, the second line and how many', () => {
    const long = read([{ id: 'h_a', x: 0, y: 0, text: 'x'.repeat(500), sub: 'y'.repeat(500), size: 's' }]);
    expect(long?.headings?.[0].text).toHaveLength(MAX_HEADING_TEXT);
    expect(long?.headings?.[0].sub).toHaveLength(MAX_HEADING_SUB);
    const many = read(Array.from({ length: MAX_HEADINGS + 20 }, (_, i) => ({ id: `h_${i}`, x: 0, y: 0, text: 'H' })));
    expect(many?.headings).toHaveLength(MAX_HEADINGS);
  });

  it('has none on a board saved without, and the board version is unchanged', () => {
    expect(read([])?.headings).toBeUndefined();
    expect(
      parseBoard({ version: BOARD_VERSION, frames: [frame], notes: [], connectors: [] })?.headings,
    ).toBeUndefined();
    expect(BOARD_VERSION).toBe(2);
  });

  it('reads back what it saves', () => {
    const board = withHeading(base, newHeading(10, 20, { text: 'Case studies', sub: 'four of them', size: 's' }));
    expect(parseBoard(JSON.parse(boardText(board)))).toEqual(board);
  });

  it('leaves a line to a heading with nothing to end on', () => {
    const board = read([{ id: 'h_a', x: 0, y: 0, text: 'H' }], {
      connectors: [{ id: 'c_a', from: { item: 'h_a' }, to: { x: 1, y: 1 }, arrow: 'end', dash: false }],
    });
    expect(board?.connectors).toEqual([]);
  });

  it('is kept whole by a board with headings read where only the older fields are: the rest is there', () => {
    const saved = JSON.parse(boardText(withHeading(base, newHeading(0, 0, { text: 'X' }))));
    const { headings: _unknown, ...asOlder } = saved;
    expect(parseBoard(asOlder)?.frames).toHaveLength(1);
    expect(saved.version).toBe(BOARD_VERSION);
  });
});

describe('changing headings', () => {
  const h = newHeading(0, 0, { text: 'One' });
  const board = withHeading(base, h);

  it('adds, patches and removes one', () => {
    expect(headingsOf(board)).toEqual([h]);
    expect(headingsOf(withHeadingPatched(board, h.id, { text: 'Two', size: 'l' }))[0]).toMatchObject({
      text: 'Two',
      size: 'l',
    });
    expect(headingsOf(withoutItem(board, h.id))).toEqual([]);
    expect(headingsOf(base)).toEqual([]);
  });

  it('moves with a drag', () => {
    const moved = movedOnBoard(board, { item: { kind: 'heading', id: h.id }, x: 40, y: 50 });
    expect(headingsOf(moved)[0]).toMatchObject({ x: 40, y: 50 });
  });

  it("is carried into every step of undo's history when another tab adds one", () => {
    type Step = { board: Board };
    const earlier = { ...base, frames: [{ ...frame, x: 7 }] };
    const out = withChangeCarried<Step>(
      base,
      board,
    )({ past: [{ board: earlier }], present: { board: base }, future: [] });
    expect(headingsOf(out.present.board)).toEqual([h]);
    expect(headingsOf(out.past[0]?.board ?? base)).toEqual([h]);
  });
});

describe('headingBoxAt', () => {
  const h = { x: -80, y: 0, text: 'Marketing', size: 'l' as const, align: 'right' as const };

  it('is as wide as its floor makes it where the board is far out, and grows leftward when right-aligned', () => {
    const far = headingBoxAt(h, 0.02);
    // 28 px floor at 2% is 1400 world px of type: far wider than the 128 it has at its own size.
    expect(far.width).toBeGreaterThan(headingBox(h).width * 5);
    expect(far.x + far.width).toBe(-80);
  });

  it('is never under the width the heading is drawn at, and equals its own size zoomed in', () => {
    expect(headingBoxAt(h, 0.02).width).toBeGreaterThanOrEqual(h.text.length * headingFont('l', 0.02) * 0.6);
    expect(headingBoxAt(h, 1).height).toBeCloseTo(128 * 1.2, 5);
  });
});
