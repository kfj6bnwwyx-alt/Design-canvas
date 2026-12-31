import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { CommentAnchor, Thread } from '../shared/comment.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';
import { clickedAnchor, offsetIn, pinRefsFor, placeCard, placePins, spotToShow, statusOf } from './pins.ts';

const thread = (id: string, anchor: CommentAnchor): Thread => ({
  id,
  anchor,
  resolved: false,
  createdAt: 'x',
  messages: [{ id: 'm', author: { kind: 'person', name: 'Ana' }, body: 'Hi', createdAt: 'x' }],
});
const element = (page = '/'): CommentAnchor => ({
  kind: 'element',
  page,
  selector: '.h',
  text: 'Orders',
  html: '<h1>',
  offset: { x: 0.5, y: 0.5 },
});
// Mobile screens: 390×844.
const a: FrameModel = { id: 'a', path: '/', device: 'Mobile', x: 0, y: 0 };
const b: FrameModel = { id: 'b', path: '/#top', device: 'Mobile', x: 500, y: 0 };
const other: FrameModel = { id: 'c', path: '/settings', device: 'Mobile', x: 1000, y: 0 };
const all = { a: true, b: true, c: true };
const box = (x: number, y: number) => ({ rect: { x, y, width: 100, height: 20 }, moved: false });

describe('clickedAnchor', () => {
  const size = { width: 100, height: 200 };
  it('pins to the screen when no element was under the click', () => {
    expect(clickedAnchor(a, size, 50, 50, null)).toEqual({ kind: 'screen', page: '/', offset: { x: 0.5, y: 0.25 } });
  });
  it('pins to the element, with the click measured inside it', () => {
    const el = {
      page: '/p',
      selector: '.h',
      text: 'T',
      html: '<h1>',
      rect: { x: 10, y: 10, width: 20, height: 20 },
    } as ElementSnapshot;
    expect(clickedAnchor(a, size, 20, 15, el)).toEqual({
      kind: 'element',
      page: '/p',
      selector: '.h',
      text: 'T',
      html: '<h1>',
      offset: { x: 0.5, y: 0.25 },
    });
  });
});

describe('spotToShow', () => {
  const spot = (id: string, frameId: string | null) => ({
    thread: thread(id, element()),
    frameId,
    x: 0,
    y: 0,
    moved: false,
  });
  const spots = [spot('t1', 'a'), spot('t1', 'b'), spot('t2', 'c')];
  it("prefers the pin on the active screen, then the thread's first", () => {
    expect(spotToShow(spots, 't1', 'b')?.frameId).toBe('b');
    expect(spotToShow(spots, 't1', 'c')?.frameId).toBe('a');
  });
  it('finds nothing for a thread with no pin', () => {
    expect(spotToShow(spots, 't9', 'a')).toBeUndefined();
  });
});

describe('placePins', () => {
  it('puts an element pin on each screen showing its page, where that screen sees the element', () => {
    const t = thread('t1', element());
    const { spots, detached } = placePins([t], [a, b, other], {}, all, {
      a: { t1: box(10, 10) },
      b: { t1: box(20, 30) },
    });
    expect(spots.map((s) => [s.frameId, s.x, s.y])).toEqual([
      ['a', 60, 20],
      ['b', 570, 40],
    ]);
    expect(detached.size).toBe(0);
  });

  it('is detached only when every screen that looked failed to find the element', () => {
    const t = thread('t1', element());
    expect(placePins([t], [a, b], {}, all, { a: { t1: null }, b: { t1: box(0, 0) } }).detached.size).toBe(0);
    expect(placePins([t], [a, b], {}, all, { a: { t1: null }, b: { t1: null } }).detached).toEqual(new Set(['t1']));
    // Not reported yet (the page is still loading): neither drawn nor detached.
    expect(placePins([t], [a, b], {}, all, {})).toEqual({ spots: [], detached: new Set() });
  });

  it('hides a pin whose element has scrolled out of its screen, without calling it detached', () => {
    const t = thread('t1', element());
    const { spots, detached } = placePins([t], [a], {}, all, { a: { t1: box(10, -400) } });
    expect(spots).toEqual([]);
    expect(detached.size).toBe(0);
  });

  it('places screen spots by fraction of each screen, and canvas spots where they are', () => {
    const onScreen = thread('t1', { kind: 'screen', page: '/', offset: { x: 0.5, y: 0.25 } });
    const onCanvas = thread('t2', { kind: 'canvas', x: -40, y: 70 });
    const { spots } = placePins([onScreen, onCanvas], [a, other], { a: { width: 400, height: 800 } }, all, {});
    expect(spots.map((s) => [s.thread.id, s.frameId, s.x, s.y])).toEqual([
      ['t1', 'a', 200, 200],
      ['t2', null, -40, 70],
    ]);
  });

  it('skips screens whose page has not loaded', () => {
    const t = thread('t1', { kind: 'screen', page: '/', offset: { x: 0, y: 0 } });
    expect(placePins([t], [a], {}, { a: false }, {}).spots).toEqual([]);
  });

  it('marks a pin whose element was found by a fallback', () => {
    const t = thread('t1', element());
    const { spots } = placePins([t], [a], {}, all, { a: { t1: { ...box(0, 0), moved: true } } });
    expect(spots[0].moved).toBe(true);
  });
});

describe('pinRefsFor', () => {
  it('lists the element threads on a screen’s page', () => {
    const threads = [
      thread('t1', element('/')),
      thread('t2', element('/settings')),
      thread('t3', { kind: 'canvas', x: 0, y: 0 }),
    ];
    expect(pinRefsFor(threads, b)).toEqual([{ id: 't1', selector: '.h', text: 'Orders', html: '<h1>' }]);
  });

  it('skips resolved threads, except the one open in the panel', () => {
    const done = { ...thread('t1', element('/')), resolved: true };
    expect(pinRefsFor([done], a)).toEqual([]);
    expect(pinRefsFor([done], a, 't1')).toHaveLength(1);
  });
});

describe('offsetIn', () => {
  it('is how far across and down a box a point is, clamped to the box', () => {
    const r = { x: 10, y: 10, width: 100, height: 50 };
    expect(offsetIn(r, 60, 20)).toEqual({ x: 0.5, y: 0.2 });
    expect(offsetIn(r, -5, 500)).toEqual({ x: 0, y: 1 });
    expect(offsetIn({ ...r, width: 0 }, 10, 10)).toEqual({ x: 0.5, y: 0 });
  });
});

describe('statusOf', () => {
  it('changes when a pin is found, moved or lost, but not when it only moves on screen', () => {
    const at = (y: number, moved = false) => ({ a: { t1: { rect: { x: 0, y, width: 1, height: 1 }, moved } } });
    expect(statusOf(at(10))).toBe(statusOf(at(400)));
    expect(statusOf(at(10))).not.toBe(statusOf(at(10, true)));
    expect(statusOf(at(10))).not.toBe(statusOf({ a: { t1: null } }));
  });
});

describe('placeCard', () => {
  const card = { width: 280, height: 200 };
  const area = { width: 1000, height: 800 };

  it('goes to the right of the pin, level with it', () => {
    expect(placeCard({ left: 100, top: 300 }, card, area)).toEqual({ left: 134, top: 274 });
  });

  it('goes to the left when the right would run off', () => {
    expect(placeCard({ left: 900, top: 300 }, card, area)).toEqual({ left: 612, top: 274 });
  });

  it('stays inside the area, however far the pin has gone', () => {
    expect(placeCard({ left: 100, top: 790 }, card, area).top).toBe(592);
    expect(placeCard({ left: 100, top: 5 }, card, area).top).toBe(8);
    expect(placeCard({ left: -500, top: 300 }, card, area).left).toBe(8);
    expect(placeCard({ left: 5000, top: 300 }, card, area).left).toBe(712);
  });
});
