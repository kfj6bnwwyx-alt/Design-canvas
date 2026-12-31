import { describe, expect, it } from 'vitest';
import { heldBoardWins } from '../shell/boardStore.ts';
import {
  type Board,
  defaultBoard,
  FRAME_GAP,
  type FrameModel,
  frameLabel,
  MAX_FRAME_HEIGHT,
  MIN_FRAME_HEIGHT,
  sizeOf,
} from './board.ts';
import { copyOfFrame, screenOnPage, variantOfFrame } from './boardChanges.ts';
import { boundsOf, knownHeight, placeFrame, planSwap } from './boardLayout.ts';
import { BOARD_VERSION, parseBoard } from './boardParse.ts';
import { boxesOverlap, itemBoxes, noteBox } from './freeSpace.ts';
import { DEFAULT_DEVICE, LABEL_SPACE } from './viewport.ts';

const frame = (id: string, x: number, y: number, device = 'Mobile'): FrameModel => ({ id, path: '/', device, x, y });

describe('planSwap', () => {
  const screen = (id: string, path: string, device = 'Laptop', more: Partial<FrameModel> = {}): FrameModel => ({
    id,
    path,
    device,
    x: 0,
    y: 0,
    ...more,
  });

  it('moves screens to the new page', () => {
    const plan = planSwap([screen('a', '/__canvas-draft/x')], '/__canvas-draft/x', '/x');
    expect(plan.move.map((f) => f.id)).toEqual(['a']);
    expect(plan.drop).toEqual([]);
  });

  it('drops a screen that would repeat one already on that page at that size', () => {
    const page = screen('page', '/');
    const plan = planSwap(
      [page, screen('won', '/__canvas-draft/x'), screen('m', '/__canvas-draft/x', 'Mobile')],
      '/__canvas-draft/x',
      '/',
    );
    expect(plan.drop).toEqual([{ frame: expect.objectContaining({ id: 'won' }), stays: page }]);
    expect(plan.move.map((f) => f.id)).toEqual(['m']);
  });

  it("doesn't count a variant as already showing the page", () => {
    const plan = planSwap(
      [screen('v', '/', 'Laptop', { variant: { name: 'A', of: 'z' } }), screen('won', '/d')],
      '/d',
      '/',
    );
    expect(plan.drop).toEqual([]);
  });
});

describe('placeFrame', () => {
  it('goes to the right of the rightmost frame, top-aligned', () => {
    const board: Board = { frames: [frame('a', 0, 40), frame('b', 500, 0)], notes: [], connectors: [] };
    const f = placeFrame(board, '/about', 'Tablet', {});
    expect(f).toMatchObject({ x: 500 + 390 + FRAME_GAP, y: 0, path: '/about', device: 'Tablet' });
  });
  it('uses the animated size while a frame is resizing', () => {
    const board: Board = { frames: [frame('a', 0, 0)], notes: [], connectors: [] };
    expect(placeFrame(board, '/', 'Mobile', { a: { width: 1000, height: 800 } }).x).toBe(1000 + FRAME_GAP);
  });
  it('goes past a note or a card where it would land on one, by its drawn height', () => {
    // A tall screen: the row below is further off than going on right.
    const board: Board = {
      frames: [frame('a', 0, 0)],
      notes: [{ id: 'n', x: 400, y: 200, runs: [] }],
      docs: [{ id: 'd', x: 800, y: 100, slug: 's', width: 400 }],
      connectors: [],
    };
    const at = placeFrame(board, '/', 'Laptop', { a: { width: 390, height: 6000 } }, { n: 884, d: 600 });
    const note = noteBox(board.notes[0], 884);
    expect(at.y).toBe(0);
    expect(at.x).toBeGreaterThanOrEqual(note.x + note.width + FRAME_GAP);
    expect(at.x).toBeGreaterThanOrEqual(800 + 400 + FRAME_GAP);
  });

  it('takes a row of its own below the screens when going right would be a long way', () => {
    // Twelve notes and four cards in a line to the right of the one screen.
    const notes = Array.from({ length: 12 }, (_, i) => ({ id: `n${i}`, x: 500 + i * 300, y: 100, runs: [] }));
    const docs = Array.from({ length: 4 }, (_, i) => ({
      id: `d${i}`,
      x: 4200 + i * 500,
      y: 100,
      slug: 's',
      width: 400,
    }));
    const board: Board = { frames: [frame('a', 0, 0)], notes, docs, connectors: [] };
    const at = placeFrame(board, '/', 'Laptop', {});
    expect(at.x).toBe(0);
    expect(at.y).toBeGreaterThan(sizeOf(board.frames[0], {}).height);
    // And the next one, with that one there, is on the board too, not over it.
    const next = placeFrame({ ...board, frames: [...board.frames, at] }, '/', 'Laptop', {});
    expect(next.y).toBeGreaterThanOrEqual(at.y);
  });

  it('never lands on a screen, note or card, wherever they are', () => {
    let seed = 7;
    const rnd = (n: number) => {
      seed = (seed * 16807) % 2147483647;
      return (seed % n) - n / 4;
    };
    for (let t = 0; t < 300; t++) {
      const board: Board = {
        frames: [frame('a', rnd(400), rnd(400)), frame('b', rnd(3000), rnd(3000))],
        notes: Array.from({ length: t % 15 }, (_, i) => ({ id: `n${i}`, x: rnd(6000), y: rnd(4000), runs: [] })),
        docs: Array.from({ length: t % 5 }, (_, i) => ({
          id: `d${i}`,
          x: rnd(6000),
          y: rnd(4000),
          slug: 's',
          width: 400,
        })),
        connectors: [],
      };
      const heights = Object.fromEntries(board.notes.map((n) => [n.id, 120 + (rnd(1200) + 300)]));
      const at = placeFrame(board, '/x', 'Laptop', {}, heights, { height: 2192 });
      const mine = { x: at.x, y: at.y - LABEL_SPACE, width: 1280, height: 2192 + LABEL_SPACE };
      for (const box of itemBoxes(board, {}, heights)) expect(boxesOverlap(mine, box)).toBe(false);
    }
  });

  it('is as tall as the screens already on the page, not the device, when it looks for room', () => {
    // A note and a card below the device's height, under where the new screen would go.
    const f0 = { id: 'f0', path: '/tall', device: 'Laptop', x: 0, y: 0 };
    const board: Board = {
      frames: [f0],
      notes: [{ id: 'n', x: 1500, y: 1300, runs: [] }],
      docs: [{ id: 'd', x: 1450, y: 1700, slug: 's', width: 400 }],
      connectors: [],
    };
    const sizes = { f0: { width: 1280, height: 2192 } };
    expect(knownHeight(board, '/tall', 'Laptop', sizes)).toBe(2192);
    expect(knownHeight(board, '/other', 'Laptop', sizes)).toBe(800);
    expect(knownHeight(board, '/tall', 'Tablet', sizes)).toBe(1024);
    const at = placeFrame(board, '/tall', 'Laptop', sizes, {}, { height: 2192, near: f0 });
    const mine = { x: at.x, y: at.y - LABEL_SPACE, width: 1280, height: 2192 + LABEL_SPACE };
    for (const box of itemBoxes(board, sizes, {})) expect(boxesOverlap(mine, box)).toBe(false);
    // Through a copy and a variant, which know the page's height themselves.
    for (const made of [copyOfFrame(board, f0, sizes), variantOfFrame(board, f0, sizes)]) {
      const m = { x: made.x, y: made.y - LABEL_SPACE, width: 1280, height: 2192 + LABEL_SPACE };
      for (const box of itemBoxes(board, sizes, {})) expect(boxesOverlap(m, box)).toBe(false);
    }
    const chosen = screenOnPage(board, sizes, { path: '/tall', device: 'Laptop', height: 640 });
    expect(chosen.height).toBe(640);
    const draft = screenOnPage(board, sizes, { path: '/tall', device: 'Laptop' });
    const d = { x: draft.x, y: draft.y - LABEL_SPACE, width: 1280, height: 2192 + LABEL_SPACE };
    for (const box of itemBoxes(board, sizes, {})) expect(boxesOverlap(d, box)).toBe(false);
  });
});

describe('boundsOf', () => {
  it('covers frames with their labels and notes', () => {
    const board: Board = {
      frames: [frame('a', 0, 0)],
      notes: [{ id: 'n', x: 500, y: 900, runs: [] }],
      connectors: [],
    };
    const b = boundsOf(board, {});
    expect(b).toMatchObject({ x: 0, y: -LABEL_SPACE });
    // A note reaches past its untilted box.
    expect(b?.width).toBeGreaterThan(740);
    expect(b?.height).toBeGreaterThan(1020 + LABEL_SPACE);
  });
});

describe('parseBoard', () => {
  const note = { id: 'n1', x: 10, y: 20, runs: [{ text: 'note' }] };
  const sticky = { id: 's1', x: 10, y: 20, text: 'note', color: 'pink' };

  it('reads the current version and the unversioned shape before it', () => {
    const board = { frames: [frame('a', 0, 0)], notes: [note], connectors: [] };
    expect(parseBoard({ version: BOARD_VERSION, ...board })).toEqual(board);
    expect(parseBoard(board)).toEqual(board);
  });

  it('rejects an unknown version and non-objects', () => {
    expect(parseBoard({ version: 99, frames: [frame('a', 0, 0)] })).toBeNull();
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
      notes: [note, { ...note, id: 'n2', x: Number.POSITIVE_INFINITY }, { ...note, id: 'bad id' }],
    });
    expect(board?.frames.map((f) => f.id)).toEqual(['ok']);
    expect(board?.notes.map((n) => n.id)).toEqual(['n1']);
  });

  it('needs at least one usable frame', () => {
    expect(parseBoard({ frames: [{ ...frame('a', 0, 0), x: 'left' }] })).toBeNull();
    expect(parseBoard({ notes: [note] })).toBeNull();
  });

  it('repairs fields it can: unknown devices, missing notes', () => {
    const board = parseBoard({ frames: [{ ...frame('a', 0, 0), device: 'Watch' }] });
    expect(board?.frames[0].device).toBe(DEFAULT_DEVICE.name);
    expect(board?.notes).toEqual([]);
    expect(board?.connectors).toEqual([]);
  });

  it('reads the sticky notes of an older board as notes, with their place and text', () => {
    const old = { frames: [frame('a', 0, 0)], stickies: [sticky, { ...sticky, id: 's2', text: 4 }] };
    for (const board of [parseBoard(old), parseBoard({ version: 1, ...old })]) {
      expect(board?.notes).toEqual([{ id: 's1', x: 10, y: 20, runs: [{ text: 'note' }] }]);
    }
    const long = parseBoard({ frames: [frame('a', 0, 0)], stickies: [{ ...sticky, text: 'x'.repeat(20_000) }] });
    expect(long?.notes[0].runs[0].text).toHaveLength(10_000);
  });

  it('keeps a line attached to an older sticky note', () => {
    const board = parseBoard({
      frames: [frame('a', 0, 0)],
      stickies: [sticky],
      connectors: [{ id: 'c1', from: { item: 's1' }, to: { item: 'a' } }],
    });
    expect(board?.connectors).toHaveLength(1);
  });

  it('caps how many frames it reads', () => {
    const frames = Array.from({ length: 80 }, (_, i) => frame(`f${i}`, i, 0));
    expect(parseBoard({ frames })?.frames).toHaveLength(50);
  });

  it('does not let one id be used by a frame and a note', () => {
    const board = parseBoard({ frames: [frame('x', 0, 0)], notes: [{ ...note, id: 'x' }] });
    expect(board?.notes).toEqual([]);
  });
});

describe('parseBoard notes and connectors', () => {
  const note = { id: 'n1', x: 1, y: 2, runs: [{ text: 'Hi ' }, { text: 'there', bold: true }] };
  const line = {
    id: 'c1',
    from: { item: 'n1', side: 'top' },
    to: { x: 5, y: 6 },
    arrow: 'both',
    dash: true,
    label: 'see',
  };

  it('round-trips them', () => {
    const board = parseBoard({ frames: [frame('a', 0, 0)], notes: [note], connectors: [line] });
    expect(board?.notes).toEqual([note]);
    expect(board?.connectors).toEqual([line]);
  });

  it('keeps hidden from AI only when it is true', () => {
    const board = parseBoard({
      frames: [frame('a', 0, 0)],
      notes: [
        { ...note, hiddenFromAI: true },
        { ...note, id: 'n2', hiddenFromAI: 'yes' },
        { ...note, id: 'n3' },
      ],
    });
    expect(board?.notes.map((n) => n.hiddenFromAI)).toEqual([true, undefined, undefined]);
  });

  it('never reads a note as anything but text runs', () => {
    const board = parseBoard({
      frames: [frame('a', 0, 0)],
      notes: [
        { ...note, runs: [{ text: '<b>x</b>', bold: 'yes' }, 4, { bold: true }] },
        { ...note, id: 'n2', runs: 'x' },
      ],
    });
    expect(board?.notes[0].runs).toEqual([{ text: '<b>x</b>' }]);
    expect(board?.notes[1].runs).toEqual([]);
  });

  it('drops a line whose thing is gone or whose point is bad, and repairs its arrow', () => {
    const board = parseBoard({
      frames: [frame('a', 0, 0)],
      notes: [note],
      connectors: [
        { ...line, id: 'c2', from: { item: 'gone' } },
        { ...line, id: 'c3', to: { x: 1e12, y: 0 } },
        { ...line, id: 'c4', from: 'n1' },
        { ...line, id: 'c5', arrow: 'sideways', dash: 'yes' },
      ],
    });
    expect(board?.connectors).toEqual([{ ...line, id: 'c5', arrow: 'end', dash: false }]);
  });

  it('forgets an unknown side and caps a label', () => {
    const board = parseBoard({
      frames: [frame('a', 0, 0)],
      notes: [note],
      connectors: [{ ...line, from: { item: 'n1', side: 'middle' }, label: 'x'.repeat(500) }],
    });
    expect(board?.connectors[0].from).toEqual({ item: 'n1' });
    expect(board?.connectors[0].label).toHaveLength(200);
  });

  it('counts tilted notes and free line ends in the bounds', () => {
    const base = { frames: [], notes: [], connectors: [] };
    const tilted = boundsOf({ ...base, notes: [{ id: 'n', x: 0, y: 0, runs: [] }] }, {});
    expect(tilted?.x).toBeLessThan(0);
    expect(tilted?.width).toBeGreaterThan(240);
    const free = boundsOf(
      { ...base, connectors: [{ ...line, from: { x: -50, y: 0 }, to: { x: 50, y: 10 } } as never] },
      {},
    );
    expect(free).toEqual({ x: -50, y: 0, width: 100, height: 10 });
  });
});

describe('parseBoard documents', () => {
  const frame = { id: 'f_one', path: '/', device: 'Laptop', x: 0, y: 0 };
  const read = (docs: unknown[], connectors: unknown[] = []) =>
    parseBoard({ version: BOARD_VERSION, frames: [frame], notes: [], docs, connectors });

  it('reads a document’s card, with a width it can be drawn at', () => {
    const board = read([
      { id: 'd_one', x: 10, y: 20, slug: 'brief', width: 5000, hiddenFromAI: true },
      { id: 'd_two', x: 0, y: 0, slug: 'notes' },
    ]);
    expect(board?.docs).toEqual([
      { id: 'd_one', x: 10, y: 20, slug: 'brief', width: 720, hiddenFromAI: true },
      { id: 'd_two', x: 0, y: 0, slug: 'notes', width: 360 },
    ]);
  });

  it('drops a card for a file name it can’t be, a file already on the board, or an id already used', () => {
    const board = read([
      { id: 'd_one', x: 0, y: 0, slug: '../secrets' },
      { id: 'd_two', x: 0, y: 0, slug: 'brief' },
      { id: 'd_three', x: 0, y: 0, slug: 'brief' },
      { id: 'f_one', x: 0, y: 0, slug: 'other' },
    ]);
    expect(board?.docs?.map((d) => d.id)).toEqual(['d_two']);
  });

  it('keeps a document hidden from AI when any of its cards says so, as the server judges it', () => {
    const board = read([
      { id: 'd_two', x: 0, y: 0, slug: 'brief' },
      { id: 'd_three', x: 0, y: 0, slug: 'brief', hiddenFromAI: true },
    ]);
    expect(board?.docs).toEqual([{ id: 'd_two', x: 0, y: 0, slug: 'brief', width: 360, hiddenFromAI: true }]);
  });

  it('lets a line attach to a document, and saves a board without any as it always was', () => {
    const line = { id: 'c_one', from: { item: 'd_one' }, to: { item: 'f_one' }, arrow: 'end' };
    expect(read([{ id: 'd_one', x: 0, y: 0, slug: 'brief' }], [line])?.connectors).toHaveLength(1);
    expect(read([])).not.toHaveProperty('docs');
  });
});

describe('frame names', () => {
  it('reads a name, trimmed and capped, and forgets a blank or non-text one', () => {
    const board = parseBoard({
      frames: [
        { ...frame('a', 0, 0), name: '  Checkout ' },
        { ...frame('b', 0, 0), name: 'x'.repeat(100) },
        { ...frame('c', 0, 0), name: '   ' },
        { ...frame('d', 0, 0), name: 4 },
      ],
    });
    expect(board?.frames.map((f) => f.name)).toEqual(['Checkout', 'x'.repeat(60), undefined, undefined]);
  });

  it('labels a frame by its variant name, then its name, then its device', () => {
    expect(frameLabel(frame('a', 0, 0))).toBe('Mobile');
    expect(frameLabel({ ...frame('a', 0, 0), name: 'Checkout' })).toBe('Checkout');
    expect(frameLabel({ ...frame('a', 0, 0), name: '  ' })).toBe('Mobile');
    expect(frameLabel({ ...frame('a', 0, 0), name: 'Checkout', variant: { name: 'Roomy', of: 'b' } })).toBe('Roomy');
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

describe('defaultBoard', () => {
  it('starts on the page the canvas was pointed at', () => {
    expect(defaultBoard('http://localhost:4321/en/').frames[0].path).toBe('/en/');
    expect(defaultBoard('http://localhost:5173/').frames[0].path).toBe('/');
    expect(defaultBoard('unknown').frames[0].path).toBe('/');
  });
});

describe('heldBoardWins', () => {
  const board = defaultBoard('http://localhost:5173/');
  const held = { board, base: 1000, by: 'p_me', legacy: false };

  it('fills in when the project has no board', () => {
    expect(
      heldBoardWins({ board, base: null, by: null, legacy: true }, { board: null, savedAt: null, savedBy: null }),
    ).toBe(true);
  });

  it('never replaces a project board with one from before boards were saved there', () => {
    const old = { board, base: null, by: null, legacy: true };
    expect(heldBoardWins(old, { board, savedAt: null, savedBy: null })).toBe(false);
    expect(heldBoardWins(old, { board, savedAt: 1000, savedBy: 'p_you' })).toBe(false);
  });

  it('leaves a copy held under the address alone, since it may be another projects', () => {
    const none = { board: null, savedAt: null, savedBy: null };
    expect(heldBoardWins({ ...held, legacy: true }, none)).toBe(false);
    // Its own evidence still counts when the project has a board.
    expect(heldBoardWins({ ...held, legacy: true }, { board, savedAt: 1000, savedBy: 'p_you' })).toBe(true);
    // A copy held for this project fills in an empty one.
    expect(heldBoardWins(held, none)).toBe(true);
  });

  it('wins while nobody else has saved since', () => {
    expect(heldBoardWins(held, { board, savedAt: 1000, savedBy: 'p_you' })).toBe(true);
  });

  it('wins over a save its own page had on the way out', () => {
    expect(heldBoardWins(held, { board, savedAt: 1001, savedBy: 'p_me' })).toBe(true);
  });

  it("loses to anyone else's later save, whatever the clocks say", () => {
    expect(heldBoardWins(held, { board, savedAt: 1001, savedBy: 'p_you' })).toBe(false);
    expect(heldBoardWins(held, { board, savedAt: 1, savedBy: 'p_you' })).toBe(false);
  });
});

describe('frame height', () => {
  const frame = { id: 'f', path: '/', device: 'Laptop', x: 0, y: 0 };

  it('takes the width from the device, and the height from the frame if it has one', () => {
    expect(sizeOf(frame, {})).toEqual({ width: 1280, height: 800 });
    expect(sizeOf({ ...frame, height: 2400 }, {})).toEqual({ width: 1280, height: 2400 });
    expect(sizeOf({ ...frame, device: 'Mobile', height: 2400 }, {})).toEqual({ width: 390, height: 2400 });
  });

  it('keeps a saved height within limits, and ignores a bad one', () => {
    const heightOf = (height: unknown) =>
      parseBoard({ version: 2, frames: [{ ...frame, height }], notes: [], connectors: [] })?.frames[0].height;
    expect(heightOf(2400.4)).toBe(2400);
    expect(heightOf(5)).toBe(MIN_FRAME_HEIGHT);
    expect(heightOf(1e9)).toBe(MAX_FRAME_HEIGHT);
    expect(heightOf('tall')).toBeUndefined();
    expect(heightOf(Number.NaN)).toBeUndefined();
  });
});

describe('a line end on an element', () => {
  const element = { page: '/', selector: 'main > button', text: 'Go', html: '<button>Go</button>' };
  const saved = (from: unknown) => ({
    version: 2,
    frames: [
      { id: 'f_a', path: '/', device: 'Laptop', x: 0, y: 0 },
      { id: 'f_b', path: '/', device: 'Laptop', x: 2000, y: 0 },
    ],
    notes: [],
    connectors: [{ id: 'c_one', from, to: { item: 'f_b' }, arrow: 'end', dash: false }],
  });

  it('is read back with its element', () => {
    expect(parseBoard(saved({ item: 'f_a', element }))?.connectors[0].from).toEqual({ item: 'f_a', element });
  });

  it('stays on its screen when the element is not one', () => {
    expect(parseBoard(saved({ item: 'f_a', element: { selector: 5 } }))?.connectors[0].from).toEqual({ item: 'f_a' });
    expect(
      parseBoard(saved({ item: 'f_a', element: { ...element, page: '//evil.example' } }))?.connectors[0].from,
    ).toEqual({ item: 'f_a' });
  });
});
