import { describe, expect, it } from 'vitest';
import type { PublishedBoard } from '../model/publishedBoard.ts';
import type { Thread } from '../shared/comment.ts';
import { followedPins, pinsToFollow, screenOfThread } from './followedPins.ts';
import { numberThreads } from './pinSpots.ts';

const msg = {
  id: 'm_one',
  author: { kind: 'person', name: 'Ana' },
  body: 'Hi',
  createdAt: '2026-12-01T09:00:00Z',
} as const;
const thread = (id: string, anchor: Thread['anchor']): Thread => ({
  id,
  anchor,
  resolved: false,
  createdAt: msg.createdAt,
  messages: [msg],
});
const onButton = thread('t_el', {
  kind: 'element',
  page: '/__canvas-draft/home',
  selector: 'button',
  text: 'Go',
  html: '<button>Go</button>',
  offset: { x: 0.5, y: 0.5 },
});
const onScreen = thread('t_sc', { kind: 'screen', page: '/__canvas-draft/home', offset: { x: 0.5, y: 0.1 } });
const elsewhere = thread('t_other', { ...onButton.anchor, page: '/other' } as Thread['anchor']);

const board: PublishedBoard = {
  version: 1,
  title: 'B',
  publishedAt: '',
  docs: {},
  ends: [],
  board: {
    frames: [
      { id: 'f_a', path: '/__canvas-draft/home', device: 'Mobile', x: 100, y: 50 },
      { id: 'f_b', path: '/__canvas-draft/home', device: 'Mobile', x: 1000, y: 50 },
    ],
    notes: [],
    connectors: [],
  },
  sources: {},
  threads: [onButton, onScreen, elsewhere],
  pins: [
    { thread: 't_sc', screen: 'f_a', x: 10, y: 10 },
    { thread: 't_sc', screen: 'f_b', x: 10, y: 10 },
  ],
};
const numbers = numberThreads(board.threads);

describe('pinsToFollow', () => {
  it('follows the element threads on the page a screen shows', () => {
    expect(pinsToFollow(board.threads, '/__canvas-draft/home')).toEqual([
      { id: 't_el', selector: 'button', text: 'Go', html: '<button>Go</button>' },
    ]);
  });
});

describe('followedPins', () => {
  it('keeps published pins on screens without a linked inspector', () => {
    const { spots } = followedPins(board, numbers, {}, {});
    expect(spots.map((s) => [s.thread.id, s.screen, s.x, s.y])).toEqual([
      ['t_sc', 'f_a', 110, 60],
      ['t_sc', 'f_b', 1010, 60],
    ]);
  });

  it('puts a linked screen’s element pin on its element, and marks one found by a fallback', () => {
    const rects = { f_a: { t_el: { rect: { x: 20, y: 100, width: 100, height: 40 }, moved: true } } };
    const { spots, placed } = followedPins(board, numbers, { f_a: '/__canvas-draft/home' }, rects);
    const mine = spots.filter((s) => s.screen === 'f_a');
    expect(mine.find((s) => s.thread.id === 't_el')).toMatchObject({ x: 170, y: 170, moved: true });
    // The spot on the screen is worked out again from its page, not taken from what was published.
    expect(mine.find((s) => s.thread.id === 't_sc')).toMatchObject({ x: 100 + 195, y: 50 + 84.4 });
    expect(placed.has('t_el')).toBe(true);
  });

  it('draws no pin for an element scrolled out of its screen or not found, but counts the first as placed', () => {
    const pages = { f_a: '/__canvas-draft/home' };
    const away = followedPins(board, numbers, pages, {
      f_a: { t_el: { rect: { x: 0, y: -500, width: 10, height: 10 }, moved: false } },
    });
    expect(away.spots.some((s) => s.thread.id === 't_el')).toBe(false);
    expect(away.placed.has('t_el')).toBe(true);
    const lost = followedPins(board, numbers, pages, { f_a: { t_el: null } });
    expect(lost.placed.has('t_el')).toBe(false);
  });
});

describe('screenOfThread', () => {
  const numbers = numberThreads(board.threads);
  const pages = { f_a: '/__canvas-draft/home' };
  const box = { rect: { x: 10, y: 20, width: 30, height: 40 }, moved: false };

  it('is the screen the pin is followed to, which was never published with one', () => {
    expect(screenOfThread(board, numbers, pages, { f_a: { t_el: box } }, 't_el')).toBe('f_a');
  });

  it('is that screen still with the element scrolled out of it, where there is no pin', () => {
    const below = { rect: { ...box.rect, y: 5000 }, moved: false };
    expect(screenOfThread(board, numbers, pages, { f_a: { t_el: below } }, 't_el')).toBe('f_a');
  });

  it('is where it was published for a screen that isn’t followed, and nowhere for a thread with no place', () => {
    const published = { ...board, pins: [{ thread: 't_other', screen: 'f_b', x: 1, y: 2 }] };
    expect(screenOfThread(published, numbers, {}, {}, 't_other')).toBe('f_b');
    expect(screenOfThread(board, numbers, {}, {}, 't_el')).toBeNull();
    expect(screenOfThread(board, numbers, {}, {}, 't_nothing')).toBeNull();
  });
});
