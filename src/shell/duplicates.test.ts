import { describe, expect, it } from 'vitest';
import { type Board, FRAME_GAP, type FrameModel, NOTE_SIZE } from '../model/board.ts';
import { BOARD_VERSION, MAX_BOARD_DOCS, MAX_COORD, MAX_NOTES, parseBoard } from '../model/boardParse.ts';
import { boxesOverlap, clearOfOthers, freeRow, itemBoxes, noteBox } from '../model/freeSpace.ts';
import { LABEL_SPACE } from '../model/viewport.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import {
  docCopy,
  duplicateOf,
  FULL_BOARD,
  FULL_DOCS,
  FULL_NOTES,
  NO_ROOM,
  whyNoDocCopy,
  whyNotDuplicated,
  withDuplicate,
} from './duplicates.ts';

const frame = (id: string, x: number, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/',
  device: 'Laptop',
  x,
  y: 0,
  ...more,
});
const boardOf = (...frames: FrameModel[]): Board => ({ frames, notes: [], connectors: [] });

describe('freeRow', () => {
  it('starts right beside what it follows when nothing is in the way', () => {
    const b = boardOf(frame('a', 0));
    expect(
      freeRow(b, {}, {}, { after: { x: 0, y: 0, width: 1280, height: 800 }, widths: [100, 200], height: 100 }),
    ).toEqual([1280 + FRAME_GAP, 1280 + FRAME_GAP + 100 + FRAME_GAP]);
  });

  it('steps past a note in the row, and ignores what is above it', () => {
    const b: Board = {
      ...boardOf(frame('a', 0)),
      notes: [
        { id: 'n', x: 1300, y: 10, runs: [] },
        { id: 'high', x: 1300, y: -1000, runs: [] },
      ],
    };
    const [x] = freeRow(b, {}, {}, { after: { x: 0, y: 0, width: 1280, height: 800 }, widths: [100], height: 100 });
    const note = noteBox(b.notes[0], 120);
    expect(x).toBe(note.x + note.width + FRAME_GAP);
  });

  it('counts a screen’s label as part of it', () => {
    // A screen whose label reaches down into the row's top.
    const b = boardOf(frame('a', 0), frame('below', 1280 + FRAME_GAP, { y: 100 + LABEL_SPACE / 2 }));
    const [x] = freeRow(b, {}, {}, { after: { x: 0, y: 0, width: 1280, height: 800 }, widths: [100], height: 100 });
    expect(x).toBe(1280 + FRAME_GAP + 1280 + FRAME_GAP);
  });
});

describe('duplicateOf', () => {
  it('goes past a tall note by the height it is drawn at', () => {
    const b: Board = {
      ...boardOf(frame('a', 0)),
      notes: [{ id: 'tall', x: 1300, y: 600, runs: [] }],
    };
    const copy = duplicateOf(b, { kind: 'frame', id: 'a' }, {}, { tall: 900 });
    const note = noteBox(b.notes[0], 900);
    expect(copy?.kind === 'frame' && copy.frame.x).toBeGreaterThanOrEqual(note.x + note.width + FRAME_GAP);
    const blind = duplicateOf(b, { kind: 'frame', id: 'a' }, {});
    expect(blind?.kind === 'frame' && blind.frame.x).toBeLessThan(note.x + note.width + FRAME_GAP);
  });

  it('copies a screen’s page, size, height and name beside it, as an ordinary screen', () => {
    const b = boardOf(
      frame('a', 0, { name: 'Home', height: 1200, ready: true, sizeSet: 's', optionOf: 'x' }),
      frame('b', 0, { sizeSet: 's' }),
    );
    const copy = duplicateOf(b, { kind: 'frame', id: 'a' }, {});
    expect(copy?.kind).toBe('frame');
    if (copy?.kind !== 'frame') return;
    expect(copy.frame).toEqual({
      id: expect.any(String),
      path: '/',
      device: 'Laptop',
      x: 1280 + FRAME_GAP,
      y: 0,
      height: 1200,
      name: 'Home',
    });
    expect(copy.frame.id).not.toBe('a');
    expect(withDuplicate(b, copy).frames).toHaveLength(3);
  });

  it('copies a variant as the plain page, without the variant’s name, since its edits stay with the variant', () => {
    const b = boardOf(frame('a', 0), frame('v', 2000, { variant: { name: 'Roomy', of: 'a' } }));
    const copy = duplicateOf(b, { kind: 'frame', id: 'v' }, {});
    expect(copy?.kind === 'frame' && copy.frame.name).toBeUndefined();
    expect(copy?.kind === 'frame' && copy.frame.variant).toBeUndefined();
  });

  it('adds nothing past the board’s caps, which a reload would drop', () => {
    const full = boardOf(...Array.from({ length: MAX_SCREENS }, (_, i) => frame(`f${i}`, i * 2000)));
    expect(duplicateOf(full, { kind: 'frame', id: 'f0' }, {})).toBeNull();
    const notes = Array.from({ length: MAX_NOTES }, (_, i) => ({ id: `n${i}`, x: 0, y: i * 200, runs: [] }));
    expect(duplicateOf({ ...boardOf(frame('a', 0)), notes }, { kind: 'note', id: 'n0' }, {})).toBeNull();
  });

  it('refuses a copy with no room for it before where a saved board can be read, so copies never stack', () => {
    const b = boardOf(frame('a', MAX_COORD - 100));
    expect(duplicateOf(b, { kind: 'frame', id: 'a' }, {})).toBeNull();
    const notes = [{ id: 'n', x: MAX_COORD - 10, y: 0, runs: [] }];
    expect(duplicateOf({ ...b, notes }, { kind: 'note', id: 'n' }, {})).toBeNull();
    // With room, it fits and reads back.
    const room = boardOf(frame('a', MAX_COORD - 2 * 1280 - 200));
    const copy = duplicateOf(room, { kind: 'frame', id: 'a' }, {});
    expect(
      copy?.kind === 'frame' && parseBoard({ version: BOARD_VERSION, ...withDuplicate(room, copy) })?.frames,
    ).toHaveLength(2);
  });

  it('goes below a screen near the board’s right end rather than to a right-hand spot that is off the board', () => {
    const b = boardOf(frame('a', MAX_COORD - 1280 - 100));
    const copy = duplicateOf(b, { kind: 'frame', id: 'a' }, {});
    expect(copy?.kind === 'frame' && copy.frame.x).toBe(MAX_COORD - 1280 - 100);
    expect(copy?.kind === 'frame' && copy.frame.y).toBeGreaterThan(0);
    expect(whyNotDuplicated(b, { kind: 'frame', id: 'a' }, {})).toBeNull();
  });

  it('goes to the other way round when the nearer one ends past the board', () => {
    // Right end of the board with something right below: the way on right is off it, so it goes down past that.
    const b = boardOf(
      frame('a', MAX_COORD - 500, { device: 'Mobile' }),
      frame('b', MAX_COORD - 500, { y: 900, device: 'Mobile' }),
    );
    const copy = duplicateOf(b, { kind: 'frame', id: 'a' }, {});
    expect(copy?.kind === 'frame' && copy.frame.x).toBe(MAX_COORD - 500);
    expect(copy?.kind === 'frame' && copy.frame.y).toBeGreaterThan(900);
    // Mirror: bottom end with something to its right.
    const m = boardOf(frame('a', 0, { device: 'Mobile' }), frame('b', 450, { device: 'Mobile' }));
    const low = { ...m, frames: m.frames.map((f) => ({ ...f, y: MAX_COORD - 900 })) };
    const c2 = duplicateOf(low, { kind: 'frame', id: 'a' }, {});
    expect(c2?.kind === 'frame' && c2.frame.x).toBeGreaterThan(450);
  });

  it('copies a note stacked at the right end', () => {
    const notes = [
      { id: 'n', x: MAX_COORD - 300, y: 0, runs: [] },
      { id: 'm', x: MAX_COORD - 300, y: 240, runs: [] },
    ];
    const d = duplicateOf({ ...boardOf(), notes }, { kind: 'note', id: 'n' }, {});
    expect(d?.kind === 'note' && d.note.x).toBe(MAX_COORD - 300);
  });

  it('copies anywhere on the board over nothing, or refuses only with no room (random boards)', () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let run = 0; run < 300; run++) {
      const edge = () =>
        rnd() < 0.5 ? MAX_COORD - Math.floor(rnd() * 1500) : Math.floor(rnd() * 3000) - MAX_COORD / 2;
      const frames = Array.from({ length: 1 + Math.floor(rnd() * 5) }, (_, i) =>
        frame(`f${i}`, edge(), { y: edge(), device: 'Mobile' }),
      );
      const b = boardOf(...frames);
      const copy = duplicateOf(b, { kind: 'frame', id: 'f0' }, {});
      if (copy?.kind !== 'frame') continue;
      expect(copy.frame.x + 390).toBeLessThanOrEqual(MAX_COORD);
      expect(copy.frame.y + 844).toBeLessThanOrEqual(MAX_COORD);
      expect(clearOfOthers(withDuplicate(b, copy), [copy.frame.id], {})).toBe(true);
    }
  });

  it('says why a copy is refused', () => {
    const b = boardOf(frame('a', 0), frame('edge', MAX_COORD - 100));
    expect(whyNotDuplicated(b, { kind: 'frame', id: 'a' }, {})).toBeNull();
    expect(whyNotDuplicated(b, { kind: 'frame', id: 'edge' }, {})).toBe(NO_ROOM);
    const full = boardOf(...Array.from({ length: MAX_SCREENS }, (_, i) => frame(`f${i}`, i * 2000)));
    expect(whyNotDuplicated(full, { kind: 'frame', id: 'f0' }, {})).toBe(FULL_BOARD);
    const notes = Array.from({ length: MAX_NOTES }, (_, i) => ({ id: `n${i}`, x: 0, y: i * 200, runs: [] }));
    expect(whyNotDuplicated({ ...b, notes }, { kind: 'note', id: 'n0' }, {})).toBe(FULL_NOTES);
  });

  it('copies a note’s text beside it', () => {
    const b: Board = {
      ...boardOf(frame('a', 0)),
      notes: [{ id: 'n', x: 0, y: -500, runs: [{ text: 'hi', bold: true }], hiddenFromAI: true }],
    };
    const copy = duplicateOf(b, { kind: 'note', id: 'n' }, {});
    expect(copy).toEqual({
      kind: 'note',
      note: {
        id: expect.any(String),
        x: 240 + FRAME_GAP,
        y: -500,
        runs: [{ text: 'hi', bold: true }],
        hiddenFromAI: true,
      },
    });
    expect(copy?.kind === 'note' && withDuplicate(b, copy).notes).toHaveLength(2);
  });

  it('leaves documents, lines and missing things alone', () => {
    const b = boardOf(frame('a', 0));
    expect(duplicateOf(b, { kind: 'doc', id: 'd' }, {})).toBeNull();
    expect(duplicateOf(b, { kind: 'connector', id: 'c' }, {})).toBeNull();
    expect(duplicateOf(b, { kind: 'frame', id: 'gone' }, {})).toBeNull();
  });
});

describe('where a duplicate goes', () => {
  const at = (d: ReturnType<typeof duplicateOf>) => (d?.kind === 'frame' ? d.frame : null);

  it('is at the right of its screen when that is free', () => {
    const copy = at(duplicateOf(boardOf(frame('a', 0)), { kind: 'frame', id: 'a' }, {}));
    expect(copy).toMatchObject({ x: 1280 + FRAME_GAP, y: 0 });
  });

  it('is below it when the right is taken', () => {
    const b = boardOf(frame('a', 0), frame('b', 1280 + FRAME_GAP));
    const copy = at(duplicateOf(b, { kind: 'frame', id: 'a' }, {}));
    expect(copy?.x).toBe(0);
    expect(copy?.y).toBeGreaterThanOrEqual(800 + FRAME_GAP);
  });

  it('is near its screen in a grid, not past the end of the whole row', () => {
    // Two rows of four screens: the right and the below of the first are taken.
    const grid = Array.from({ length: 8 }, (_, i) =>
      frame(`g${i}`, (i % 4) * (1280 + FRAME_GAP), { y: Math.floor(i / 4) * (800 + FRAME_GAP + LABEL_SPACE) }),
    );
    const copy = at(duplicateOf(boardOf(...grid), { kind: 'frame', id: 'g0' }, {}));
    expect(copy).not.toBeNull();
    expect(copy?.x).toBe(0);
    expect(copy?.y).toBeGreaterThan(grid[4].y);
    // Not 2,000 px or more away, as going past the row was.
    expect(Math.hypot(copy?.x ?? 0, copy?.y ?? 0)).toBeLessThan(2 * (800 + FRAME_GAP + LABEL_SPACE) + 400);
  });

  it('goes the nearer way round what is in the way, never over a note, a card or a screen', () => {
    let seed = 11;
    const rnd = (n: number) => {
      seed = (seed * 16807) % 2147483647;
      return seed % n;
    };
    for (let t = 0; t < 300; t++) {
      const b: Board = {
        frames: [
          frame('a', 0),
          ...Array.from({ length: t % 5 }, (_, i) => frame(`o${i}`, rnd(6000) - 1000, { y: rnd(4000) - 500 })),
        ],
        notes: Array.from({ length: t % 12 }, (_, i) => ({
          id: `n${i}`,
          x: rnd(6000) - 500,
          y: rnd(3000) - 500,
          runs: [],
        })),
        docs: Array.from({ length: t % 4 }, (_, i) => ({
          id: `d${i}`,
          x: rnd(6000),
          y: rnd(3000),
          slug: 's',
          width: 400,
        })),
        connectors: [],
      };
      // A screen that was put over something by hand isn't a case: duplicate a clear one.
      if (!clearOfOthers(b, ['a'], {})) continue;
      const copy = at(duplicateOf(b, { kind: 'frame', id: 'a' }, {}));
      if (!copy) continue;
      const mine = { x: copy.x, y: copy.y - LABEL_SPACE, width: 1280, height: 800 + LABEL_SPACE };
      for (const box of itemBoxes(b, {}, {})) expect(boxesOverlap(mine, box)).toBe(false);
    }
  });

  it('puts a note by its note the same way: right, else below, never over another', () => {
    const notes = [
      { id: 'a', x: 0, y: 0, runs: [] },
      { id: 'b', x: NOTE_SIZE.width + FRAME_GAP, y: 0, runs: [] },
    ];
    const b: Board = { frames: [], notes, connectors: [] };
    const copy = duplicateOf(b, { kind: 'note', id: 'a' }, {});
    expect(copy?.kind === 'note' && copy.note.x).toBe(0);
    expect(copy?.kind === 'note' && copy.note.y).toBeGreaterThan(NOTE_SIZE.height);
  });
});

describe('docCopy', () => {
  const doc = { id: 'd1', x: 0, y: 0, slug: 'plan', width: 500, hiddenFromAI: true };
  const withDocs = (...docs: Board['docs'] & object): Board => ({ ...boardOf(), docs });

  it('is a card of the same width beside it for the copy’s file, hidden from AI as it is', () => {
    const copy = docCopy(withDocs(doc), doc, 'plan-copy', {}, { d1: 700 });
    expect(copy).toMatchObject({ x: 500 + FRAME_GAP, y: 0, slug: 'plan-copy', width: 500, hiddenFromAI: true });
    expect(copy?.id).not.toBe('d1');
  });

  it('goes over nothing', () => {
    const other = { ...doc, id: 'd2', slug: 'other', x: 500 + FRAME_GAP };
    const copy = docCopy(withDocs(doc, other), doc, 'plan-copy', {}, { d1: 700, d2: 700 });
    expect(copy?.y).toBeGreaterThanOrEqual(700);
  });

  it('says why there can’t be one: the board is full, or ends there', () => {
    expect(whyNoDocCopy(withDocs(doc), doc, {})).toBeNull();
    const full = Array.from({ length: MAX_BOARD_DOCS }, (_, i) => ({ ...doc, id: `d${i}`, slug: `s${i}` }));
    expect(whyNoDocCopy(withDocs(...full), full[0], {})).toBe(FULL_DOCS);
    const edge = { ...doc, x: MAX_COORD - 100 };
    expect(whyNoDocCopy(withDocs(edge), edge, {})).toBe(NO_ROOM);
    expect(docCopy(withDocs(edge), edge, 'x', {})).toBeNull();
  });
});
