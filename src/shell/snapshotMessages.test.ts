import { describe, expect, it } from 'vitest';
import type { ElementSnapshot, InspectorMessage, ShellMessage } from '../shared/protocol.ts';
import { onPage, SNAPSHOT_FROM, sentToSnapshot, takenFromLive, takenFromSnapshot } from './snapshotMessages.ts';

const say = (type: string): InspectorMessage => ({ type }) as InspectorMessage;
const tell = (type: string): ShellMessage => ({ type }) as ShellMessage;

describe('takenFromSnapshot', () => {
  it('takes pointing, picking, commenting and following pins', () => {
    for (const type of ['selected', 'deselected', 'comment-at', 'pin-rects', 'pointer-over', 'context-menu'])
      expect(takenFromSnapshot(say(type))).toBe(true);
  });

  it('takes the gestures that go to the board', () => {
    for (const type of ['wheel', 'wheel-kept', 'pan-by', 'pan-key', 'shortcut', 'pressed', 'keyed', 'escaped'])
      expect(takenFromSnapshot(say(type))).toBe(true);
  });

  it('leaves out what is about a page loading, which a snapshot has no business saying', () => {
    for (const type of [
      'hello',
      'ready',
      'navigated',
      'page-links',
      'draft-text',
      'text-editing',
      'page-height',
      'page-snapshot',
    ])
      expect(takenFromSnapshot(say(type))).toBe(false);
    for (const type of ['motion-held', 'detached', 'attached', 'described', 'measured'])
      expect(takenFromSnapshot(say(type))).toBe(false);
  });
});

describe('takenFromLive', () => {
  it('takes everything while no snapshot can be inspected', () => {
    for (const type of ['selected', 'pin-rects', 'ready', 'page-height'])
      expect(takenFromLive(say(type), false)).toBe(true);
  });

  it('leaves picking and pins to the snapshot while one is being inspected, and takes the page’s own news', () => {
    for (const type of ['selected', 'deselected', 'comment-at', 'pin-rects'])
      expect(takenFromLive(say(type), true)).toBe(false);
    for (const type of ['ready', 'navigated', 'page-height', 'page-snapshot'])
      expect(takenFromLive(say(type), true)).toBe(true);
  });
});

describe('what Show similar says', () => {
  it('goes to a snapshot, and is heard from it and from the live page under it', () => {
    expect(sentToSnapshot({ type: 'show-similar', ask: null })).toBe(true);
    expect(takenFromSnapshot(say('similar-found'))).toBe(true);
    expect(takenFromLive(say('similar-found'), true)).toBe(true);
  });
});

describe('onPage', () => {
  const element = { id: 'e1', tag: 'h1', page: '/__canvas-snapshot/s1?v=3', selector: 'h1' } as ElementSnapshot;

  it('puts a picked element on the page the screen shows', () => {
    const msg = onPage({ type: 'selected', element }, SNAPSHOT_FROM, '/shop?x=1');
    expect(msg).toEqual({ type: 'selected', element: { ...element, page: '/shop?x=1' } });
  });

  it('puts a commented element on it too, and leaves a click on no element alone', () => {
    expect(onPage({ type: 'comment-at', x: 1, y: 2, element }, SNAPSHOT_FROM, '/shop')).toEqual({
      type: 'comment-at',
      x: 1,
      y: 2,
      element: { ...element, page: '/shop' },
    });
    const bare: InspectorMessage = { type: 'comment-at', x: 1, y: 2, element: null };
    expect(onPage(bare, SNAPSHOT_FROM, '/shop')).toBe(bare);
  });

  it('leaves everything else as it was', () => {
    const msg: InspectorMessage = { type: 'deselected' };
    expect(onPage(msg, SNAPSHOT_FROM, '/shop')).toBe(msg);
  });

  it('leaves what a live page says as it is: its address is the screen’s', () => {
    const msg: InspectorMessage = { type: 'selected', element };
    expect(onPage(msg, 'http://localhost:4420', '/shop')).toBe(msg);
  });
});

describe('sentToSnapshot', () => {
  it('sends what reads: the mode, picking, pins and focus', () => {
    for (const type of ['set-mode', 'select', 'select-parent', 'deselect', 'track-pins', 'set-focus', 'board-wheel'])
      expect(sentToSnapshot(tell(type))).toBe(true);
  });

  it('sends nothing that would change the page', () => {
    for (const type of ['set-style', 'reset', 'set-theme', 'working', 'keep-snapshots', 'pin-window', 'describe'])
      expect(sentToSnapshot(tell(type))).toBe(false);
  });
});
