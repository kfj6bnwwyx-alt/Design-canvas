// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest';
import { pointerSpot, watchPointerSpot } from './pointerSpot.ts';

beforeEach(() => {
  document.body.innerHTML = '';
});

function boxAt(left: number, top: number, width: number, height: number) {
  const el = document.createElement('div');
  document.body.append(el);
  el.getBoundingClientRect = () => ({ left, top, right: left + width, bottom: top + height }) as DOMRect;
  return el;
}

/** As if each box were what's on top wherever it is. */
const onTop = (x: number, y: number) =>
  [...document.body.children].find((el) => {
    const r = el.getBoundingClientRect();
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
  }) ?? null;

describe('pointerSpot', () => {
  it('knows nothing before the pointer is seen', () => {
    expect(pointerSpot(onTop).over(boxAt(0, 0, 100, 100))).toBe(false);
  });

  it('says where the last real spot was, and nothing once it is forgotten or made up', () => {
    const spot = pointerSpot(onTop);
    expect(spot.at()).toBeNull();
    spot.seen({ isTrusted: false, clientX: 1, clientY: 2 });
    expect(spot.at()).toBeNull();
    spot.seen({ isTrusted: true, clientX: 30, clientY: 40 });
    expect(spot.at()).toEqual({ x: 30, y: 40 });
    spot.forget();
    expect(spot.at()).toBeNull();
  });

  it('says whether the last real spot is inside a box as it is now', () => {
    const spot = pointerSpot(onTop);
    const box = boxAt(0, 0, 100, 100);
    spot.seen({ isTrusted: true, clientX: 50, clientY: 50 });
    expect(spot.over(box)).toBe(true);
    box.getBoundingClientRect = () => ({ left: 200, top: 0, right: 300, bottom: 100 }) as DOMRect;
    expect(spot.over(box)).toBe(false);
  });

  it('ignores a spot the page made up, and a box no longer there', () => {
    const spot = pointerSpot(onTop);
    const box = boxAt(0, 0, 100, 100);
    spot.seen({ isTrusted: false, clientX: 50, clientY: 50 });
    expect(spot.over(box)).toBe(false);
    spot.seen({ isTrusted: true, clientX: 50, clientY: 50 });
    box.remove();
    expect(spot.over(box)).toBe(false);
  });
});

describe('a spot that no longer says where the pointer is', () => {
  it('is not on a box with something else on top of it there, such as a menu', () => {
    const spot = pointerSpot(() => menu);
    const box = boxAt(0, 0, 100, 100);
    const menu = boxAt(40, 40, 30, 30);
    spot.seen({ isTrusted: true, clientX: 50, clientY: 50 });
    expect(spot.over(box)).toBe(false);
  });

  it('is forgotten when the pointer leaves the window, or the window loses focus to elsewhere', async () => {
    const spot = pointerSpot(onTop);
    const box = boxAt(0, 0, 100, 100);
    const stop = watchPointerSpot(spot, document, window);
    spot.seen({ isTrusted: true, clientX: 50, clientY: 50 });
    document.documentElement.dispatchEvent(new PointerEvent('pointerleave'));
    expect(spot.over(box)).toBe(false);

    spot.seen({ isTrusted: true, clientX: 50, clientY: 50 });
    const hasFocus = document.hasFocus;
    document.hasFocus = () => false;
    window.dispatchEvent(new Event('blur'));
    await new Promise((r) => setTimeout(r, 0));
    expect(spot.over(box)).toBe(false);
    document.hasFocus = hasFocus;
    stop();
  });
});

describe('a frame whose pointer events the board never hears', () => {
  // A sandboxed draft runs in a process of its own: the board's last event is just outside it, where the pointer went in.
  it('has the pointer when the last spot is within reach of its edge, and keeps it until the board hears it elsewhere', () => {
    const spot = pointerSpot(onTop, 32);
    const frame = boxAt(100, 0, 100, 100);
    spot.seen({ isTrusted: true, clientX: 80, clientY: 50 });
    expect(spot.over(frame)).toBe(true);
    // The board pans it along under the pointer, which is still somewhere in it.
    frame.getBoundingClientRect = () => ({ left: 300, top: 0, right: 400, bottom: 100 }) as DOMRect;
    expect(spot.over(frame)).toBe(true);
    spot.seen({ isTrusted: true, clientX: 600, clientY: 50 });
    expect(spot.over(frame)).toBe(false);
  });

  it('not when the spot is out of reach, nor with something else on top at its edge', () => {
    const spot = pointerSpot(onTop, 32);
    const frame = boxAt(100, 0, 100, 100);
    spot.seen({ isTrusted: true, clientX: 50, clientY: 50 });
    expect(spot.over(frame)).toBe(false);
    const covered = pointerSpot(() => null, 32);
    covered.seen({ isTrusted: true, clientX: 80, clientY: 50 });
    expect(covered.over(frame)).toBe(false);
  });

  it('has the pointer wherever the last spot was when it is known to have gone in, until it is heard elsewhere', () => {
    for (const reach of [0, 32]) {
      const spot = pointerSpot(onTop, reach);
      const frame = boxAt(100, 0, 100, 100);
      spot.enter(frame);
      expect(spot.over(frame)).toBe(true);
      spot.seen({ isTrusted: true, clientX: 600, clientY: 50 });
      expect(spot.over(frame)).toBe(false);
      spot.enter(frame);
      expect(spot.over(frame)).toBe(true);
      spot.forget();
      expect(spot.over(frame)).toBe(false);
      frame.remove();
    }
  });

  it('is forgotten with the spot', () => {
    const spot = pointerSpot(onTop, 32);
    const frame = boxAt(100, 0, 100, 100);
    spot.seen({ isTrusted: true, clientX: 80, clientY: 50 });
    expect(spot.over(frame)).toBe(true);
    spot.forget();
    expect(spot.over(frame)).toBe(false);
  });
});
