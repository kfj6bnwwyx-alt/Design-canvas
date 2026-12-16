import { describe, expect, it, vi } from 'vitest';
import { SnapshotWindows } from './snapshotWindows.ts';

function frame(win: object = {}): HTMLIFrameElement {
  return { contentWindow: win } as unknown as HTMLIFrameElement;
}

describe('SnapshotWindows', () => {
  it('knows a screen by the window of its snapshot frame, and no other', () => {
    const windows = new SnapshotWindows();
    const mine = {};
    windows.register('a', frame(mine));
    expect(windows.frameOf(mine as MessageEventSource)).toBe('a');
    expect(windows.frameOf({} as MessageEventSource)).toBeUndefined();
    expect(windows.frameOf(null)).toBeUndefined();
    windows.register('a', null);
    expect(windows.frameOf(mine as MessageEventSource)).toBeUndefined();
  });

  it('can be inspected only once its inspector was answered and its page said ready', () => {
    const windows = new SnapshotWindows();
    windows.register('a', frame());
    windows.ready('a');
    expect(windows.isReading('a')).toBe(false);
    windows.welcomed('a');
    expect(windows.isWelcomed('a')).toBe(true);
    expect(windows.isReading('a')).toBe(false);
    windows.ready('a');
    expect(windows.isReading('a')).toBe(true);
    expect(windows.reading()).toEqual({ a: true });
  });

  it('starts over when it is given another frame, and when the screen leaves', () => {
    const windows = new SnapshotWindows();
    windows.register('a', frame());
    windows.welcomed('a');
    windows.ready('a');
    windows.register('a', frame());
    expect(windows.isReading('a')).toBe(false);
    expect(windows.isWelcomed('a')).toBe(false);
    windows.welcomed('a');
    windows.ready('a');
    windows.register('a', null);
    expect(windows.reading()).toEqual({});
    windows.ready('a');
    expect(windows.isReading('a')).toBe(false);
  });

  it('tells listeners only when the screens that can be inspected change, and hands the same object until then', () => {
    const windows = new SnapshotWindows();
    const heard = vi.fn();
    windows.subscribe(heard);
    windows.register('a', frame());
    expect(heard).not.toHaveBeenCalled();
    windows.welcomed('a');
    const before = windows.reading();
    windows.ready('a');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(windows.reading()).not.toBe(before);
    const now = windows.reading();
    windows.ready('a');
    windows.register('b', frame());
    expect(windows.reading()).toBe(now);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('hears the live page while it takes over a selection, until the snapshot goes or is replaced', () => {
    const windows = new SnapshotWindows();
    windows.register('a', frame());
    windows.handOver('b');
    expect(windows.isHandingOver('b')).toBe(false);
    windows.handOver('a');
    expect(windows.isHandingOver('a')).toBe(true);
    windows.register('a', null);
    expect(windows.isHandingOver('a')).toBe(false);
  });

  it('takes a link a snapshot tells of only once, soon after the board asked for it', () => {
    const windows = new SnapshotWindows();
    const post = vi.fn();
    windows.register('a', frame({ postMessage: post }));
    windows.followLink('a', 1, 2, 1000);
    expect(post).not.toHaveBeenCalled(); // not yet inspectable
    expect(windows.takeAsk('a', 1000)).toBe(false);
    windows.welcomed('a');
    windows.ready('a');
    windows.followLink('a', 1, 2, 1000);
    expect(post).toHaveBeenCalledWith({ type: 'link-at', x: 1, y: 2, channel: expect.any(String) }, '*');
    expect(windows.takeAsk('a', 1500)).toBe(true);
    expect(windows.takeAsk('a', 1500)).toBe(false);
    windows.followLink('a', 1, 2, 1000);
    expect(windows.takeAsk('a', 3000)).toBe(false);
  });
});
