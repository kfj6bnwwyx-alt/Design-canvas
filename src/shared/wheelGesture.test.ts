import { describe, expect, it } from 'vitest';
import { routeWheel, WHEEL_QUIET_MS, WheelLatch, WheelNotice, type WheelSituation } from './wheelGesture.ts';

const plain: WheelSituation = { zoom: false, focused: true, ongoing: null, canScroll: () => true };

describe('routeWheel', () => {
  it('pans the board over anything not focused, even what could scroll', () => {
    expect(routeWheel({ ...plain, focused: false })).toBe('board');
  });

  it('always zooms the board, focused or not', () => {
    expect(routeWheel({ ...plain, zoom: true })).toBe('board');
    expect(routeWheel({ ...plain, zoom: true, ongoing: 'item' })).toBe('board');
  });

  it('scrolls a focused thing that can scroll', () => {
    expect(routeWheel(plain)).toBe('item');
  });

  it('offers a focused thing that cannot scroll to the page first, then the board', () => {
    expect(routeWheel({ ...plain, canScroll: () => false })).toBe('item-first');
  });

  it('keeps panning when a pan crosses a focused thing', () => {
    expect(routeWheel({ ...plain, ongoing: 'board' })).toBe('board');
  });

  it('keeps a scroll inside the focused thing at the end of its content', () => {
    expect(routeWheel({ ...plain, ongoing: 'item', canScroll: () => false })).toBe('item');
  });

  it('only asks whether something can scroll when it matters', () => {
    let asked = 0;
    const canScroll = () => {
      asked++;
      return true;
    };
    routeWheel({ ...plain, focused: false, canScroll });
    routeWheel({ ...plain, ongoing: 'item', canScroll });
    expect(asked).toBe(0);
  });
});

describe('WheelLatch', () => {
  it('has no gesture at first', () => {
    expect(new WheelLatch().ongoing(0)).toBeNull();
  });

  it('keeps the owner while the wheel keeps coming, and lets go after the quiet time', () => {
    const latch = new WheelLatch();
    latch.claim('board', 1000);
    expect(latch.ongoing(1000 + WHEEL_QUIET_MS)).toBe('board');
    latch.claim('board', 1100);
    expect(latch.ongoing(1100 + WHEEL_QUIET_MS)).toBe('board');
    expect(latch.ongoing(1101 + WHEEL_QUIET_MS)).toBeNull();
  });

  it('changes hands when claimed', () => {
    const latch = new WheelLatch(100);
    latch.claim('item', 0);
    latch.claim('board', 10);
    expect(latch.ongoing(20)).toBe('board');
  });
});

describe('WheelNotice', () => {
  it('tells at most every so often', () => {
    const notice = new WheelNotice(50);
    expect(notice.due(0)).toBe(true);
    expect(notice.due(30)).toBe(false);
    expect(notice.due(50)).toBe(true);
  });

  it('tells straight away after a reset', () => {
    const notice = new WheelNotice(50);
    notice.due(0);
    notice.reset();
    expect(notice.due(1)).toBe(true);
  });
});
