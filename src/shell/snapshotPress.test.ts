import { describe, expect, it } from 'vitest';
import { isPlainClick, pagePoint, shouldFollow, shouldReplay } from './snapshotPress.ts';

describe('pagePoint', () => {
  it('is the point itself at full size', () => {
    const box = { left: 100, top: 50, width: 390, height: 800 };
    expect(pagePoint({ x: 140, y: 60 }, box, { width: 390, height: 800 })).toEqual({ x: 40, y: 10 });
  });

  it('undoes the zoom', () => {
    const box = { left: 100, top: 50, width: 195, height: 400 };
    expect(pagePoint({ x: 120, y: 55 }, box, { width: 390, height: 800 })).toEqual({ x: 40, y: 10 });
  });

  it('has no answer for a frame with no size', () => {
    expect(
      pagePoint({ x: 1, y: 1 }, { left: 0, top: 0, width: 0, height: 10 }, { width: 390, height: 800 }),
    ).toBeNull();
    expect(pagePoint({ x: 1, y: 1 }, { left: 0, top: 0, width: 10, height: 10 }, { width: 0, height: 0 })).toBeNull();
  });

  it('has no answer for a point that is not a number', () => {
    expect(
      pagePoint({ x: Number.NaN, y: 1 }, { left: 0, top: 0, width: 10, height: 10 }, { width: 10, height: 10 }),
    ).toBeNull();
  });
});

describe('isPlainClick', () => {
  it('is a press that stayed', () => {
    expect(isPlainClick({ x: 10, y: 10 }, { x: 12, y: 11 })).toBe(true);
  });

  it('is not a drag', () => {
    expect(isPlainClick({ x: 10, y: 10 }, { x: 30, y: 10 })).toBe(false);
  });
});

describe('shouldReplay', () => {
  const press = {
    down: { x: 1, y: 1, pointerId: 1 },
    up: { x: 1, y: 1, pointerId: 1 },
    button: 0,
    ctrlKey: false,
    takesPointer: true,
  };

  it('replays a primary click on a frame that takes the pointer', () => {
    expect(shouldReplay(press)).toBe(true);
  });

  it('leaves a right press, a drag and a frame the board holds the pointer from', () => {
    expect(shouldReplay({ ...press, button: 2 })).toBe(false);
    expect(shouldReplay({ ...press, up: { x: 40, y: 1, pointerId: 1 } })).toBe(false);
    expect(shouldReplay({ ...press, takesPointer: false })).toBe(false);
  });

  it('leaves a Ctrl press, which a Mac takes for a right-click', () => {
    expect(shouldReplay({ ...press, ctrlKey: true })).toBe(false);
  });

  it("leaves an up that is not its down's pointer", () => {
    expect(shouldReplay({ ...press, up: { x: 1, y: 1, pointerId: 2 } })).toBe(false);
  });
});

describe('shouldFollow', () => {
  const click = {
    down: { x: 1, y: 1, pointerId: 1 },
    up: { x: 1, y: 1, pointerId: 1 },
    button: 0,
    modified: false,
    trusted: true,
  };

  it('follows a plain, trusted click of the primary button', () => {
    expect(shouldFollow(click)).toBe(true);
  });

  it('leaves a drag, another button, a held key, a script and an up that is not its down', () => {
    expect(shouldFollow({ ...click, up: { x: 40, y: 1, pointerId: 1 } })).toBe(false);
    expect(shouldFollow({ ...click, button: 2 })).toBe(false);
    expect(shouldFollow({ ...click, modified: true })).toBe(false);
    expect(shouldFollow({ ...click, trusted: false })).toBe(false);
    expect(shouldFollow({ ...click, up: { x: 1, y: 1, pointerId: 2 } })).toBe(false);
  });
});
