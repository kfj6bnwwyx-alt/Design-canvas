import { describe, expect, it } from 'vitest';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import type { Thread } from '../shared/comment.ts';
import { numberThreads, pinSpots, placedThreads, spotFor } from './pinSpots.ts';

const msg = {
  id: 'm_one',
  author: { kind: 'person', name: 'Ana' },
  body: 'Hi',
  createdAt: '2026-12-01T09:00:00Z',
} as const;
const thread = (id: string, createdAt: string, anchor: Thread['anchor']): Thread => ({
  id,
  anchor,
  resolved: false,
  createdAt,
  messages: [msg],
});
const screenAnchor = { kind: 'screen', page: '/', offset: { x: 0.5, y: 0.5 } } as const;

const board = (over: Partial<PublishedBoard> = {}): PublishedBoard => ({
  version: 1,
  title: 'B',
  publishedAt: '',
  docs: {},
  ends: [],
  board: {
    frames: [
      { id: 'f_one', path: '/', device: 'Laptop', x: 100, y: 50 },
      { id: 'f_two', path: '/', device: 'Mobile', x: 2000, y: 50 },
    ],
    notes: [],
    connectors: [],
  },
  sources: {},
  threads: [],
  pins: [],
  ...over,
});

describe('numberThreads', () => {
  it('numbers by when a thread began, not by where it sits in the list', () => {
    const late = thread('t_late', '2026-12-02T09:00:00Z', screenAnchor);
    const early = thread('t_early', '2026-12-01T09:00:00Z', screenAnchor);
    expect(numberThreads([late, early])).toEqual(
      new Map([
        ['t_early', 1],
        ['t_late', 2],
      ]),
    );
  });

  it('keeps the file’s order for threads with the same time, or none that reads', () => {
    const a = thread('t_a', 'soon', screenAnchor);
    const b = thread('t_b', 'later', screenAnchor);
    expect([...numberThreads([a, b]).keys()]).toEqual(['t_a', 't_b']);
  });
});

describe('pinSpots', () => {
  it('puts a screen pin at the screen’s position plus its own', () => {
    const t = thread('t_one', '2026-12-01T09:00:00Z', screenAnchor);
    const spots = pinSpots(board({ threads: [t], pins: [{ thread: 't_one', screen: 'f_two', x: 10, y: 20 }] }));
    expect(spots).toMatchObject([{ number: 1, screen: 'f_two', x: 2010, y: 70 }]);
  });

  it('puts a canvas thread at its own spot', () => {
    const t = thread('t_one', '2026-12-01T09:00:00Z', { kind: 'canvas', x: -30, y: 400 });
    expect(pinSpots(board({ threads: [t] }))).toMatchObject([{ screen: null, x: -30, y: 400 }]);
  });

  it('draws a pin on each screen a thread was recorded on', () => {
    const t = thread('t_one', '2026-12-01T09:00:00Z', screenAnchor);
    const pins = [
      { thread: 't_one', screen: 'f_one', x: 0, y: 0 },
      { thread: 't_one', screen: 'f_two', x: 0, y: 0 },
    ];
    expect(pinSpots(board({ threads: [t], pins })).map((s) => s.screen)).toEqual(['f_one', 'f_two']);
  });

  it('leaves out a thread with nowhere to point, and a pin whose screen is gone', () => {
    const lost = thread('t_lost', '2026-12-01T09:00:00Z', screenAnchor);
    const gone = thread('t_gone', '2026-12-01T10:00:00Z', screenAnchor);
    const spots = pinSpots(
      board({ threads: [lost, gone], pins: [{ thread: 't_gone', screen: 'f_none', x: 0, y: 0 }] }),
    );
    expect(spots).toEqual([]);
  });

  it('prefers the recorded pin over a canvas spot', () => {
    const t = thread('t_one', '2026-12-01T09:00:00Z', { kind: 'canvas', x: 1, y: 1 });
    const spots = pinSpots(board({ threads: [t], pins: [{ thread: 't_one', screen: 'f_one', x: 5, y: 5 }] }));
    expect(spots).toHaveLength(1);
    expect(spots[0].screen).toBe('f_one');
  });
});

describe('a thread on a whole document', () => {
  it('sits on its card, and nowhere when the board has none', () => {
    const t = thread('t_one', '2026-12-01T09:00:00Z', { kind: 'doc', slug: 'pricing' });
    const card = { id: 'd_a', slug: 'pricing', x: 100, y: 40, width: 200 };
    const with_ = board({ threads: [t] });
    expect(pinSpots({ ...with_, board: { ...with_.board, docs: [card] } })).toMatchObject([
      { screen: null, x: 270, y: 40 },
    ]);
    expect(pinSpots(with_)).toEqual([]);
  });
});

describe('placedThreads and spotFor', () => {
  it('finds a thread’s pin and the threads that have one', () => {
    const t = thread('t_one', '2026-12-01T09:00:00Z', { kind: 'canvas', x: 1, y: 1 });
    const spots = pinSpots(board({ threads: [t] }));
    expect(placedThreads(spots).has('t_one')).toBe(true);
    expect(spotFor(spots, 't_one')?.x).toBe(1);
    expect(spotFor(spots, 't_other')).toBeUndefined();
  });
});
