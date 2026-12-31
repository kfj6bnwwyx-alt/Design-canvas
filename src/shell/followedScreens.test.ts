import { describe, expect, it, vi } from 'vitest';
import type { Connector, FrameModel } from '../model/board.ts';
import type { CommentAnchor, Thread } from '../shared/comment.ts';
import { FollowedScreens, screensFollowed } from './followedScreens.ts';

const frame = (id: string, path: string): FrameModel => ({ id, path, device: 'Laptop', x: 0, y: 0 });
const thread = (anchor: CommentAnchor, resolved = false): Thread => ({
  id: 't',
  anchor,
  resolved,
  createdAt: '2026-01-01',
  messages: [],
});
const offset = { x: 0.5, y: 0.5 };
const frames = [frame('a', '/'), frame('b', '/about'), frame('c', '/other')];

describe('screensFollowed', () => {
  const element = (page: string): CommentAnchor => ({
    kind: 'element',
    page,
    selector: 'h1',
    text: '',
    html: '',
    offset,
  });

  it('has every screen of a page with an open comment on an element of it, or the open one', () => {
    expect(screensFollowed(frames, [thread(element('/about'))], [])).toEqual(['b']);
    expect(screensFollowed(frames, [thread(element('/about'), true)], [])).toEqual([]);
    expect(screensFollowed(frames, [thread(element('/about'), true)], [], 't')).toEqual(['b']);
  });

  it('has none for a comment on the board or on a screen as a whole', () => {
    expect(screensFollowed(frames, [thread({ kind: 'canvas', x: 0, y: 0 })], [])).toEqual([]);
    expect(screensFollowed(frames, [thread({ kind: 'screen', page: '/', offset })], [])).toEqual([]);
  });

  it('has the screen a line ends on an element of, not one it ends on as a whole', () => {
    const ref = { page: '/other', selector: 'h1', text: '', html: '' };
    const line = (to: object) => ({ id: 'l', from: { x: 0, y: 0 }, to }) as unknown as Connector;
    expect(screensFollowed(frames, [], [line({ item: 'c' })])).toEqual([]);
    expect(screensFollowed(frames, [], [line({ item: 'c', element: ref })])).toEqual(['c']);
  });
});

describe('FollowedScreens', () => {
  it('tells only when the screens change', () => {
    const store = new FollowedScreens();
    const told = vi.fn();
    store.subscribe(told);
    store.set([]);
    expect(told).not.toHaveBeenCalled();
    store.set(['a', 'b']);
    store.set(['b', 'a']);
    expect(told).toHaveBeenCalledOnce();
    expect(store.has('a')).toBe(true);
    store.set(['b', 'c']);
    expect(store.has('a')).toBe(false);
    expect(told).toHaveBeenCalledTimes(2);
  });
});
