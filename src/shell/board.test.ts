import { describe, expect, it } from 'vitest';
import {
  BOARD_VERSION,
  type Board,
  boundsOf,
  FRAME_GAP,
  type FrameModel,
  parseBoard,
  placeFrame,
  samePage,
  tidyUp,
} from './board.ts';
import { DEFAULT_DEVICE, LABEL_SPACE } from './viewport.ts';

const frame = (id: string, x: number, y: number, device = 'Mobile'): FrameModel => ({ id, path: '/', device, x, y });

describe('placeFrame', () => {
  it('goes to the right of the rightmost frame, top-aligned', () => {
    const board: Board = { frames: [frame('a', 0, 40), frame('b', 500, 0)], stickies: [] };
    const f = placeFrame(board, '/about', 'Tablet', {});
    expect(f).toMatchObject({ x: 500 + 390 + FRAME_GAP, y: 0, path: '/about', device: 'Tablet' });
  });
  it('uses the animated size while a frame is resizing', () => {
    const board: Board = { frames: [frame('a', 0, 0)], stickies: [] };
    expect(placeFrame(board, '/', 'Mobile', { a: { width: 1000, height: 800 } }).x).toBe(1000 + FRAME_GAP);
  });
});

describe('samePage', () => {
  it('ignores the hash but not the query', () => {
    expect(samePage('/orders#top', '/orders')).toBe(true);
    expect(samePage('/orders?page=2', '/orders')).toBe(false);
  });
});

describe('tidyUp', () => {
  it('keeps the left-to-right order and spaces frames evenly on one row', () => {
    const tidy = tidyUp([frame('b', 900, 120), frame('a', 10, 30), frame('c', 2000, -50, 'Tablet')]);
    expect(tidy.map((f) => [f.id, f.x, f.y])).toEqual([
      ['b', 10 + 390 + FRAME_GAP, -50],
      ['a', 10, -50],
      ['c', 10 + 2 * (390 + FRAME_GAP), -50],
    ]);
  });
});

describe('boundsOf', () => {
  it('covers frames with their labels and stickies', () => {
    const board: Board = {
      frames: [frame('a', 0, 0)],
      stickies: [{ id: 's', x: 500, y: 900, text: '', color: 'yellow' }],
    };
    expect(boundsOf(board, {})).toEqual({ x: 0, y: -LABEL_SPACE, width: 700, height: 1060 + LABEL_SPACE });
  });
});

describe('parseBoard', () => {
  const sticky = { id: 's1', x: 10, y: 20, text: 'note', color: 'pink' };

  it('reads the current version and the unversioned shape before it', () => {
    const board = { frames: [frame('a', 0, 0)], stickies: [sticky] };
    expect(parseBoard({ version: BOARD_VERSION, ...board })).toEqual(board);
    expect(parseBoard(board)).toEqual(board);
  });

  it('rejects an unknown version and non-objects', () => {
    expect(parseBoard({ version: 99, frames: [frame('a', 0, 0)], stickies: [] })).toBeNull();
    expect(parseBoard(null)).toBeNull();
    expect(parseBoard([frame('a', 0, 0)])).toBeNull();
    expect(parseBoard('board')).toBeNull();
  });

  it('drops invalid entries one by one and keeps the rest', () => {
    const board = parseBoard({
      frames: [
        frame('ok', 0, 0),
        { ...frame('far', 0, 0), x: 1e12 },
        { ...frame('nan', 0, 0), y: Number.NaN },
        { ...frame('rel', 0, 0), path: 'orders' },
        { ...frame('offsite', 0, 0), path: '//evil.example/' },
        { ...frame('offsite2', 0, 0), path: '/\\evil.example/' },
        { ...frame('offsite3', 0, 0), path: '/\t/evil.example/' },
        { ...frame('offsite4', 0, 0), path: '/\n/evil.example/' },
        frame('ok', 5, 5), // duplicate id
        { ...frame('bad id', 0, 0) },
        'frame',
      ],
      stickies: [sticky, { ...sticky, id: 's2', x: Number.POSITIVE_INFINITY }, { ...sticky, id: 's3', text: 4 }],
    });
    expect(board?.frames.map((f) => f.id)).toEqual(['ok']);
    expect(board?.stickies.map((s) => s.id)).toEqual(['s1']);
  });

  it('needs at least one usable frame', () => {
    expect(parseBoard({ frames: [{ ...frame('a', 0, 0), x: 'left' }], stickies: [] })).toBeNull();
    expect(parseBoard({ stickies: [sticky] })).toBeNull();
  });

  it('repairs fields it can: unknown devices and colours, missing stickies, long text', () => {
    const board = parseBoard({
      frames: [{ ...frame('a', 0, 0), device: 'Watch' }],
      stickies: [{ ...sticky, color: 'purple', text: 'x'.repeat(20_000) }],
    });
    expect(board?.frames[0].device).toBe(DEFAULT_DEVICE.name);
    expect(board?.stickies[0].color).toBe('yellow');
    expect(board?.stickies[0].text).toHaveLength(10_000);
    expect(parseBoard({ frames: [frame('a', 0, 0)] })?.stickies).toEqual([]);
  });

  it('caps how many frames it reads', () => {
    const frames = Array.from({ length: 80 }, (_, i) => frame(`f${i}`, i, 0));
    expect(parseBoard({ frames, stickies: [] })?.frames).toHaveLength(50);
  });

  it('does not let one id be used by a frame and a sticky', () => {
    const board = parseBoard({ frames: [frame('x', 0, 0)], stickies: [{ ...sticky, id: 'x' }] });
    expect(board?.stickies).toEqual([]);
  });
});

describe('parseBoard variants', () => {
  it('keeps a variant whose name was cleared, under a placeholder name', () => {
    const board = parseBoard({ frames: [{ ...frame('a', 0, 0), variant: { name: '  ', of: 'b' } }] });
    expect(board?.frames[0].variant).toEqual({ name: 'Variant', of: 'b' });
  });
  it('drops a malformed variant but keeps the frame', () => {
    const board = parseBoard({ frames: [{ ...frame('a', 0, 0), variant: { name: 'X', of: 'bad id!' } }] });
    expect(board?.frames[0]).not.toHaveProperty('variant');
  });
});
