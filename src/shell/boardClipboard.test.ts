import { describe, expect, it } from 'vitest';
import { type Board, FRAME_GAP, type FrameModel, type Note } from '../model/board.ts';
import { MAX_NOTES } from '../model/boardParse.ts';
import { FULL_BOARD, FULL_NOTES, NO_ROOM, withDuplicate } from '../model/duplicates.ts';
import { boxesOverlap, itemBoxes } from '../model/freeSpace.ts';
import { MAX_SCREENS } from '../shared/proposal.ts';
import { boardClipboard, canCopy, clipOf, NOTHING_COPIED, pasteOf, whyNotPasted } from './boardClipboard.ts';

const frame = (id: string, x: number, more: Partial<FrameModel> = {}): FrameModel => ({
  id,
  path: '/pricing',
  device: 'Laptop',
  x,
  y: 0,
  ...more,
});
const note = (id: string, x: number, more: Partial<Note> = {}): Note => ({
  id,
  x,
  y: 0,
  runs: [{ text: 'Hi' }],
  ...more,
});
const boardOf = (frames: FrameModel[], notes: Note[] = []): Board => ({ frames, notes, connectors: [] });

describe('copying', () => {
  it('takes a snapshot of a screen or a note, and nothing else', () => {
    const b = boardOf([frame('a', 0, { name: 'Pricing', height: 900 })], [note('n', 2000)]);
    expect(clipOf(b, { kind: 'frame', id: 'a' }, {})).toMatchObject({
      kind: 'frame',
      frame: { id: 'a', name: 'Pricing' },
      size: { width: 1280, height: 900 },
    });
    expect(clipOf(b, { kind: 'note', id: 'n' }, {}, { n: 150 })).toMatchObject({ kind: 'note', height: 150 });
    expect(clipOf(b, { kind: 'doc', id: 'd' }, {})).toBeNull();
    expect(clipOf(b, { kind: 'frame', id: 'gone' }, {})).toBeNull();
    expect(canCopy({ kind: 'doc', id: 'd' })).toBe(false);
    expect(canCopy({ kind: 'note', id: 'n' })).toBe(true);
  });

  it('keeps the size the screen was drawn at, though its page followed it', () => {
    const b = boardOf([frame('a', 0)]);
    expect(clipOf(b, { kind: 'frame', id: 'a' }, { a: { width: 1280, height: 2400 } })).toMatchObject({
      size: { width: 1280, height: 2400 },
    });
  });

  it('holds one thing in memory, and loses it when told', () => {
    expect(boardClipboard.get()).toBeNull();
    const clip = clipOf(boardOf([frame('a', 0)]), { kind: 'frame', id: 'a' }, {});
    boardClipboard.set(clip);
    expect(boardClipboard.get()).toBe(clip);
    boardClipboard.set(null);
    expect(boardClipboard.get()).toBeNull();
  });
});

describe('pasting a screen', () => {
  const b = boardOf([
    frame('a', 0, { name: 'Pricing', height: 900, variant: { name: 'B', of: 'x' }, ready: true, sizeSet: 's' }),
  ]);
  const clip = clipOf(b, { kind: 'frame', id: 'a' }, {});

  it('puts an ordinary copy beside the original, as a duplicate does', () => {
    const copy = pasteOf(b, clip as NonNullable<typeof clip>, {});
    expect(copy).toMatchObject({
      kind: 'frame',
      frame: { path: '/pricing', device: 'Laptop', name: 'Pricing', height: 900, x: 1280 + FRAME_GAP, y: 0 },
    });
    expect(copy?.kind === 'frame' && copy.frame.variant).toBeFalsy();
    expect(copy?.kind === 'frame' && copy.frame.sizeSet).toBeFalsy();
    expect(copy?.kind === 'frame' && copy.frame.id).not.toBe('a');
  });

  it('puts it at the pointer when that is free, and by it when it is not', () => {
    const c = clip as NonNullable<typeof clip>;
    const free = pasteOf(b, c, {}, {}, { x: 5000, y: 3000 });
    expect(free).toMatchObject({ frame: { x: 5000, y: 3000 } });
    const over = pasteOf(b, c, {}, {}, { x: 100, y: 100 });
    if (over?.kind !== 'frame') throw new Error('no paste');
    const grown = withDuplicate(b, over);
    const boxes = itemBoxes(grown, {}, {});
    expect(boxes.filter((x) => boxesOverlap(x, boxes[boxes.length - 1]))).toHaveLength(1);
  });

  it('pastes again beside the first copy, and after the original is gone', () => {
    const c = clip as NonNullable<typeof clip>;
    const first = pasteOf(b, c, {});
    if (first?.kind !== 'frame') throw new Error('no paste');
    const second = pasteOf(withDuplicate(b, first), c, {});
    expect(second).toMatchObject({ kind: 'frame' });
    expect(second?.kind === 'frame' && [second.frame.x, second.frame.y]).not.toEqual([first.frame.x, first.frame.y]);
    const without = pasteOf(boardOf([frame('z', 0)]), c, {});
    expect(without).toMatchObject({ frame: { path: '/pricing', x: 1280 + FRAME_GAP } });
  });

  it('follows the original to where it is now', () => {
    const moved = boardOf([frame('a', 4000, { name: 'Pricing' })]);
    expect(pasteOf(moved, clip as NonNullable<typeof clip>, {})).toMatchObject({
      frame: { x: 4000 + 1280 + FRAME_GAP },
    });
  });
});

describe('pasting a note', () => {
  const b = boardOf([frame('f', 0)], [note('n', 2000, { hiddenFromAI: true })]);
  const clip = clipOf(b, { kind: 'note', id: 'n' }, {}) as NonNullable<ReturnType<typeof clipOf>>;

  it('is a copy of its text, with its hiding, beside the original or at the pointer', () => {
    const beside = pasteOf(b, clip, {});
    expect(beside).toMatchObject({ kind: 'note', note: { runs: [{ text: 'Hi' }], hiddenFromAI: true } });
    expect(beside?.kind === 'note' && beside.note.id).not.toBe('n');
    expect(pasteOf(b, clip, {}, {}, { x: 9000, y: 9000 })).toMatchObject({ note: { x: 9000, y: 9000 } });
  });
});

describe('what can’t be pasted', () => {
  const b = boardOf([frame('a', 0)], [note('n', 2000)]);
  const frameClip = clipOf(b, { kind: 'frame', id: 'a' }, {});
  const noteClip = clipOf(b, { kind: 'note', id: 'n' }, {});

  it('says why not: nothing copied, a full board, or no room', () => {
    expect(whyNotPasted(b, null, {})).toBe(NOTHING_COPIED);
    expect(whyNotPasted(b, frameClip, {})).toBeNull();
    const fullOfScreens = boardOf(Array.from({ length: MAX_SCREENS }, (_, i) => frame(`f${i}`, i * 1400)));
    expect(whyNotPasted(fullOfScreens, frameClip, {})).toBe(FULL_BOARD);
    expect(pasteOf(fullOfScreens, frameClip as NonNullable<typeof frameClip>, {})).toBeNull();
    const fullOfNotes = boardOf(
      [],
      Array.from({ length: MAX_NOTES }, (_, i) => note(`n${i}`, i * 300)),
    );
    expect(whyNotPasted(fullOfNotes, noteClip, {})).toBe(FULL_NOTES);
    const atTheEdge = boardOf([frame('a', 0)]);
    const edge = { ...(frameClip as NonNullable<typeof frameClip>), frame: frame('a', 10_000_000) };
    expect(whyNotPasted(atTheEdge, edge, {}, {}, { x: 10_000_000, y: 0 })).toBe(NO_ROOM);
  });
});
