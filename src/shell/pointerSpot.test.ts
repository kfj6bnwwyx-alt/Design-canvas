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
