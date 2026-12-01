import { describe, expect, it } from 'vitest';
import type { CommentAnchor, Thread } from '../../src/shared/comment.ts';
import type { ScreenSource } from '../../src/shared/published.ts';
import type { FrameModel } from '../../src/shell/board.ts';
import { elementsToFind, publishedPins } from './pins.ts';

const thread = (id: string, anchor: CommentAnchor): Thread => ({
  id,
  anchor,
  resolved: false,
  createdAt: '2026-12-01T09:00:00Z',
  messages: [{ id: 'm', author: { kind: 'person', name: 'Ana' }, body: 'Hi', createdAt: '2026-12-01T09:00:00Z' }],
});
// Laptop is 1280 wide; this one is 1000 tall.
const laptop: FrameModel = { id: 'f_a', path: '/', device: 'Laptop', x: 0, y: 0, height: 1000 };
const other: FrameModel = { id: 'f_b', path: '/about', device: 'Laptop', x: 0, y: 0, height: 1000 };
const image: ScreenSource = { kind: 'image', file: 'shots/f_a.png', capturedAt: 'now', width: 1280, height: 1000 };
const element = (offset = { x: 0.5, y: 0.5 }): CommentAnchor => ({
  kind: 'element',
  page: '/',
  selector: 'h1',
  text: 'Hi',
  html: '<h1>Hi</h1>',
  offset,
});

describe('publishedPins', () => {
  it('puts a screen spot at its offset on each screen showing its page', () => {
    const t = thread('t_a', { kind: 'screen', page: '/#top', offset: { x: 0.25, y: 0.5 } });
    expect(publishedPins([t], [laptop, other], {}, {})).toEqual([{ thread: 't_a', screen: 'f_a', x: 320, y: 500 }]);
  });

  it('puts an element’s pin where the element was found in the picture', () => {
    const found = { f_a: { t_a: { x: 100, y: 50, width: 200, height: 40 } } };
    expect(publishedPins([thread('t_a', element())], [laptop], { f_a: image }, found)).toEqual([
      { thread: 't_a', screen: 'f_a', x: 200, y: 70 },
    ]);
  });

  it('gives no pin to an element not found, hidden, off the picture, or on a screen with no picture', () => {
    const t = thread('t_a', element());
    expect(publishedPins([t], [laptop], { f_a: image }, { f_a: { t_a: null } })).toEqual([]);
    expect(publishedPins([t], [laptop], { f_a: image }, { f_a: { t_a: { x: 0, y: 0, width: 0, height: 0 } } })).toEqual(
      [],
    );
    expect(
      publishedPins([t], [laptop], { f_a: image }, { f_a: { t_a: { x: 10, y: 2000, width: 10, height: 10 } } }),
    ).toEqual([]);
    const live: ScreenSource = { kind: 'live', url: 'https://example.com/' };
    expect(publishedPins([t], [laptop], { f_a: live }, { f_a: { t_a: { x: 1, y: 1, width: 1, height: 1 } } })).toEqual(
      [],
    );
  });

  it('leaves a canvas spot to the viewer', () => {
    expect(publishedPins([thread('t_a', { kind: 'canvas', x: 5, y: 5 })], [laptop], {}, {})).toEqual([]);
  });
});

it('looks for the elements of threads on a screen’s page', () => {
  const threads = [thread('t_a', element()), thread('t_b', { kind: 'screen', page: '/', offset: { x: 0, y: 0 } })];
  expect(elementsToFind(threads, laptop)).toEqual([{ thread: 't_a', selector: 'h1' }]);
  expect(elementsToFind(threads, other)).toEqual([]);
});
