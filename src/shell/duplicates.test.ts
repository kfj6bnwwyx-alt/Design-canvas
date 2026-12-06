import { describe, expect, it } from 'vitest';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { type Board, FRAME_GAP, type FrameModel } from './board.ts';
import { BOARD_VERSION, MAX_COORD, MAX_NOTES, parseBoard } from './boardParse.ts';
import { duplicateOf, FULL_BOARD, FULL_NOTES, NO_ROOM, whyNotDuplicated, withDuplicate } from './duplicates.ts';
import { freeRow, noteBox } from './freeSpace.ts';
import { LABEL_SPACE } from './viewport.ts';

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
