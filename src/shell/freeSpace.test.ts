import { describe, expect, it } from 'vitest';
import { type Board, FRAME_GAP, NOTE_SIZE } from './board.ts';
import { MAX_COORD } from './boardParse.ts';
import { clearOfOthers, freeAt, freeRow, itemBoxes, nearestFree, noteBox, obstaclesFor } from './freeSpace.ts';
import { LABEL_SPACE } from './viewport.ts';

const frame = (id: string, x: number, y: number) => ({ id, path: '/', device: 'Desktop', x, y });
const note = (id: string, x: number, y: number) => ({ id, x, y, runs: [] });
const board = (frames: Board['frames'], notes: Board['notes'] = [], docs?: Board['docs']): Board => ({
  frames,
  notes,
  ...(docs && { docs }),
  connectors: [],
});
/** Every frame is 100 by 100, so the arithmetic is readable. */
const square = (...ids: string[]) => Object.fromEntries(ids.map((id) => [id, { width: 100, height: 100 }]));

describe('itemBoxes', () => {
  it('is nothing for an empty board, whether or not it has a docs list', () => {
    expect(itemBoxes(board([]), {})).toEqual([]);
    expect(itemBoxes(board([], [], []), {})).toEqual([]);
  });

  it("covers a screen's label above it", () => {
    const [box] = itemBoxes(board([frame('a', 10, 50)]), square('a'));
    expect(box).toEqual({ x: 10, y: 50 - LABEL_SPACE, width: 100, height: 100 + LABEL_SPACE });
  });

  it("uses a card's measured height when it has one and a default when it has not", () => {
    const b = board([], [note('n', 0, 0)], [{ id: 'd', x: 500, y: 0, slug: 's', width: 300 }]);
    const [, measured] = itemBoxes(b, {}, { d: 640 });
    const [, unmeasured] = itemBoxes(b, {}, {});
    expect(measured.height).toBe(640);
    expect(unmeasured.height).toBeGreaterThan(0);
    expect(unmeasured.height).not.toBe(640);
    expect(measured.width).toBe(300);
  });
});

describe('noteBox', () => {
  it("is centred where the note's own box is centred, and a little bigger because it is tilted", () => {
    const box = noteBox(note('n', 100, 100), NOTE_SIZE.height);
    expect(box.x + box.width / 2).toBeCloseTo(100 + NOTE_SIZE.width / 2);
    expect(box.y + box.height / 2).toBeCloseTo(100 + NOTE_SIZE.height / 2);
    expect(box.width).toBeGreaterThan(NOTE_SIZE.width);
    expect(box.height).toBeGreaterThan(NOTE_SIZE.height);
  });

  it("follows a tall note's height", () => {
    expect(noteBox(note('n', 0, 0), 900).height).toBeGreaterThan(900);
  });
});

describe('freeRow', () => {
  const after = { x: 0, y: 0, width: 100, height: 100 };

  it('lays a row out beside the box, one gap between each', () => {
    const xs = freeRow(board([frame('a', 0, 0)]), square('a'), {}, { after, widths: [100, 50, 20], height: 100 });
    expect(xs).toEqual([180, 180 + 100 + FRAME_GAP, 180 + 100 + FRAME_GAP + 50 + FRAME_GAP]);
  });

  it('is nothing for no widths', () => {
    expect(freeRow(board([frame('a', 0, 0)]), square('a'), {}, { after, widths: [], height: 100 })).toEqual([]);
  });

  it('starts past anything the whole row would cover, not just its first screen', () => {
    // A screen at 300 is clear of a first screen 100 wide at 180, but not of the row's two.
    const b = board([frame('a', 0, 0), frame('b', 300, 0)]);
    const xs = freeRow(b, square('a', 'b'), {}, { after, widths: [100, 100], height: 100 });
    expect(xs).toEqual([300 + 100 + FRAME_GAP, 300 + 100 + FRAME_GAP + 100 + FRAME_GAP]);
  });

  it('does not mind what is above or below the row it asks for', () => {
    const b = board([frame('a', 0, 0), frame('far', 180, 1000)]);
    expect(freeRow(b, square('a', 'far'), {}, { after, widths: [100], height: 100 })).toEqual([180]);
  });
});

describe('nearestFree', () => {
  const from = { x: 0, y: 0, width: 100, height: 100 };
  const req = { from, width: 100, height: 100 };
  const rightX = 100 + FRAME_GAP;
  const belowY = 100 + FRAME_GAP + LABEL_SPACE;

  it('is to the right of the box when that is free, level with it', () => {
    const b = board([frame('a', 0, 0)]);
    expect(nearestFree(b, square('a'), {}, req)).toEqual({ x: rightX, y: 0 });
  });

  it('is below when the right is taken', () => {
    const b = board([frame('a', 0, 0), frame('r', rightX, 0)]);
    expect(nearestFree(b, square('a', 'r'), {}, req)).toEqual({ x: 0, y: belowY });
  });

  it('goes on right along the row when both are taken and that is nearer', () => {
    const b = board([frame('a', 0, 0), frame('r', rightX, 0), frame('d', 0, belowY)]);
    const spot = nearestFree(b, square('a', 'r', 'd'), {}, req);
    expect(spot).toEqual({ x: rightX + 100 + FRAME_GAP, y: 0 });
  });

  it('goes on down the column when that is nearer', () => {
    const wide = { r: { width: 600, height: 100 }, a: { width: 100, height: 100 }, d: { width: 100, height: 100 } };
    const b = board([frame('a', 0, 0), frame('r', rightX, 0), frame('d', 0, belowY)]);
    const spot = nearestFree(b, wide, {}, req);
    expect(spot.x).toBe(0);
    expect(spot.y).toBeGreaterThan(belowY);
  });

  it('never lands on anything, whatever is around the box', () => {
    const frames = [frame('a', 0, 0), frame('r', rightX, 0), frame('d', 0, belowY), frame('e', rightX, belowY)];
    const b = board(frames, [note('n', 400, 0)]);
    const spot = nearestFree(b, square('a', 'r', 'd', 'e'), {}, req);
    const probe = { x: spot.x, y: spot.y - LABEL_SPACE, width: 100, height: 100 + LABEL_SPACE };
    for (const box of itemBoxes(b, square('a', 'r', 'd', 'e'))) {
      const apart =
        probe.x >= box.x + box.width ||
        box.x >= probe.x + probe.width ||
        probe.y >= box.y + box.height ||
        box.y >= probe.y + probe.height;
      expect(apart).toBe(true);
    }
  });

  it('prefers a way that stays on the board over one past its edge', () => {
    const edge = { x: MAX_COORD - 150, y: 0, width: 100, height: 100 };
    const b = board([frame('a', edge.x, 0)]);
    // Right of it is past MAX_COORD, so it goes below.
    expect(nearestFree(b, square('a'), {}, { from: edge, width: 100, height: 100 })).toEqual({ x: edge.x, y: belowY });
  });

  it('still answers when nowhere is on the board, for the caller to refuse', () => {
    const corner = { x: MAX_COORD - 50, y: MAX_COORD - 50, width: 100, height: 100 };
    const spot = nearestFree(
      board([frame('a', corner.x, corner.y)]),
      square('a'),
      {},
      { from: corner, width: 100, height: 100 },
    );
    expect(Number.isFinite(spot.x)).toBe(true);
    expect(Number.isFinite(spot.y)).toBe(true);
  });
});

describe('freeAt', () => {
  const req = (x: number, y: number) => ({ from: { x, y, width: 100, height: 100 }, width: 100, height: 100 });

  it('is exactly where it is wanted when nothing is there', () => {
    const b = board([frame('a', 0, 0)]);
    expect(freeAt(b, square('a'), {}, req(500, 500))).toEqual({ x: 500, y: 500 });
  });

  it('allows negative places, which are on the board', () => {
    expect(freeAt(board([frame('a', 0, 0)]), square('a'), {}, req(-600, -600))).toEqual({ x: -600, y: -600 });
  });

  it('moves off a screen it would cover, and off its label', () => {
    const b = board([frame('a', 0, 0)]);
    const over = freeAt(b, square('a'), {}, req(20, 20));
    expect(over).not.toEqual({ x: 20, y: 20 });
    // Just under the screen is under its label too only when the label is in the way.
    const underLabel = freeAt(b, square('a'), {}, req(0, -10));
    expect(underLabel).not.toEqual({ x: 0, y: -10 });
  });

  it('touching an edge is clear: only overlap counts', () => {
    const b = board([frame('a', 0, 0)]);
    expect(freeAt(b, square('a'), {}, req(100, 0))).toEqual({ x: 100, y: 0 });
  });

  it('is never the wanted place when that is past the end of the board', () => {
    const b = board([frame('a', 0, 0)]);
    const spot = freeAt(b, square('a'), {}, req(MAX_COORD, 0));
    expect(spot).not.toEqual({ x: MAX_COORD, y: 0 });
  });
});

describe('clearOfOthers and obstaclesFor', () => {
  it('is true for screens that touch nothing, for no ids, and for an id that is not on the board', () => {
    const b = board([frame('a', 0, 0), frame('b', 500, 0)]);
    expect(clearOfOthers(b, ['a', 'b'], square('a', 'b'))).toBe(true);
    expect(clearOfOthers(b, [], square('a', 'b'))).toBe(true);
    expect(clearOfOthers(b, ['gone'], square('a', 'b'))).toBe(true);
  });

  it('is false when a screen covers another, a note or a card', () => {
    expect(clearOfOthers(board([frame('a', 0, 0), frame('b', 50, 50)]), ['a'], square('a', 'b'))).toBe(false);
    expect(clearOfOthers(board([frame('a', 0, 0)], [note('n', 10, 10)]), ['a'], square('a'))).toBe(false);
    const withDoc = board([frame('a', 0, 0)], [], [{ id: 'd', x: 10, y: 10, slug: 's', width: 200 }]);
    expect(clearOfOthers(withDoc, ['a'], square('a'))).toBe(false);
  });

  it("counts a screen's label as part of it", () => {
    // b sits in a's label, not on a's page.
    const b = board([frame('a', 0, 100), frame('b', 0, -20)]);
    expect(clearOfOthers(b, ['a'], square('a', 'b'))).toBe(false);
  });

  it('leaves out the screens being laid out, and keeps notes and cards', () => {
    const b = board(
      [frame('own', 0, 0), frame('other', 500, 0)],
      [note('n', 900, 0)],
      [{ id: 'd', x: 1500, y: 0, slug: 's', width: 200 }],
    );
    expect(obstaclesFor(b, square('own', 'other'), {}, new Set(['own']))).toHaveLength(3);
    expect(obstaclesFor(b, square('own', 'other'), {}, new Set(['own', 'other']))).toHaveLength(2);
  });
});
