import { describe, expect, it } from 'vitest';
import type { FrameModel } from '../model/board.ts';
import { parseSnapshotRequest, screensToAsk } from './snapshotRequests.ts';

const frame = (id: string, path: string, device: string): FrameModel =>
  ({ id, path, device, x: 0, y: 0 }) as FrameModel;

describe('parseSnapshotRequest', () => {
  it('takes a page and a width', () =>
    expect(parseSnapshotRequest({ page: '/a', width: 1280 })).toEqual({ page: '/a', width: 1280 }));
  it('refuses anything else', () => {
    expect(parseSnapshotRequest({ page: 'a', width: 1280 })).toBeNull();
    expect(parseSnapshotRequest({ page: '/a', width: 0 })).toBeNull();
    expect(parseSnapshotRequest(null)).toBeNull();
  });
});

describe('screensToAsk', () => {
  const frames = [
    frame('a', '/p', 'Laptop'),
    frame('b', '/p', 'Phone'),
    frame('c', '/q', 'Laptop'),
    frame('d', '/p', 'Laptop'),
  ];
  const sizes = {
    a: { width: 1280, height: 800 },
    b: { width: 390, height: 800 },
    c: { width: 1280, height: 800 },
    d: { width: 1280, height: 800 },
  };
  it('is the usable screens of that page at that width, in board order', () => {
    expect(screensToAsk(frames, sizes, { page: '/p', width: 1280 }, () => true)).toEqual(['a', 'd']);
    expect(screensToAsk(frames, sizes, { page: '/p', width: 1280 }, (id) => id !== 'a')).toEqual(['d']);
    expect(screensToAsk(frames, sizes, { page: '/p', width: 390 }, () => true)).toEqual(['b']);
  });
});
