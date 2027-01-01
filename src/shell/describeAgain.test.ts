import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import type { Thread } from '../shared/comment.ts';
import { screensToAsk } from './describeAgain.ts';

const frame = (id: string, path: string) => ({ id, path }) as FrameModel;
const thread: Thread = {
  id: 't1',
  anchor: { kind: 'element', page: '/a', selector: 'p', text: 'x', html: '<p>x</p>', offset: { x: 0, y: 0 } },
  resolved: false,
  createdAt: 'c',
  messages: [{ id: 'm1', author: { kind: 'person', name: 'Ana' }, body: 'b', createdAt: 'c' }],
};
const frames = [
  frame('other', '/b'),
  frame('live', '/a'),
  frame('read', '/a'),
  frame('rest', '/a'),
  frame('gone', '/a'),
];
const state = {
  connected: { other: true, live: true, read: true, rest: true },
  reading: { read: true },
  resting: (id: string) => id === 'rest',
};

describe('screensToAsk', () => {
  it('is the screens whose live page of the thread is there: not a resting one, a snapshot or one not connected', () => {
    expect(screensToAsk(thread, frames, ['.x'], state)).toEqual(['live']);
  });

  it('is none where the stored record is already under the list, so opening writes nothing', () => {
    expect(screensToAsk(thread, frames, [], state)).toEqual([]);
    const under = { ...thread, anchor: { ...thread.anchor, leftOut: ['.x'] } } as Thread;
    expect(screensToAsk(under, frames, ['.x'], state)).toEqual([]);
  });
});
