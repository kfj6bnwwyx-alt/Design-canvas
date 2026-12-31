import { describe, expect, it } from 'vitest';
import { MIN_ZOOM } from '../model/viewport.ts';
import { hasOutlineRoom, hasRoom, heldView, holeOf, OwnMoves, stepArea, viewOfStep } from './stepView.ts';

const wide = { left: 264, top: 24, width: 912, height: 796 }; // stepArea({ width: 1200, height: 900 })

describe('stepArea', () => {
  it('leaves room for the outline on a wide stage only', () => {
    expect(stepArea({ width: 1200, height: 900 })).toEqual(wide);
    expect(stepArea({ width: 600, height: 900 })).toEqual({ left: 24, top: 24, width: 552, height: 796 });
  });

  it('has no room on a stage not yet measured, or too small', () => {
    expect(hasRoom(stepArea({ width: 0, height: 0 }))).toBe(false);
    expect(hasRoom(stepArea({ width: 40, height: 900 }))).toBe(false);
    expect(hasRoom(stepArea({ width: 600, height: 100 }))).toBe(false);
    expect(hasRoom(stepArea({ width: 600, height: 900 }))).toBe(true);
  });

  it('says whether the outline has room', () => {
    expect(hasOutlineRoom({ width: 900 })).toBe(true);
    expect(hasOutlineRoom({ width: 899 })).toBe(false);
  });

  it('counts a stage of 900 px as wide', () => {
    expect(stepArea({ width: 900, height: 900 }).left).toBe(264);
    expect(stepArea({ width: 899, height: 900 }).left).toBe(24);
  });
});

describe('viewOfStep', () => {
  it('shows a small screen at 100%, centred', () => {
    const v = viewOfStep({ x: 500, y: 100, width: 400, height: 200 }, 812, wide);
    expect(v).toEqual({ z: 1, x: 264 + 456 - 700, y: 24 + 398 - 200 });
  });

  it('fits a tall page by its device’s height and starts at its top', () => {
    const box = { x: 0, y: 1000, width: 375, height: 4000 };
    const v = viewOfStep(box, 796, wide);
    expect(v.z).toBe(1);
    expect(box.y * v.z + v.y).toBe(24);
  });

  it('zooms out for a screen whose device is taller than the room', () => {
    const area = { left: 24, top: 24, width: 600, height: 406 };
    expect(viewOfStep({ x: 0, y: 0, width: 375, height: 812 }, 812, area).z).toBe(0.5);
  });

  it('never zooms out past the board’s floor', () => {
    const area = { left: 24, top: 24, width: 1, height: 1 };
    expect(viewOfStep({ x: 0, y: 0, width: 4000, height: 900 }, 900, area).z).toBe(MIN_ZOOM);
  });

  it('never fits a screen wider than its room', () => {
    expect(viewOfStep({ x: 0, y: 0, width: 1824, height: 900 }, 900, wide).z).toBe(0.5);
  });
});

describe('heldView', () => {
  it('lets a tall page move up and down, and stops at its ends', () => {
    const box = { x: 0, y: 0, width: 375, height: 4000 };
    const step = viewOfStep(box, 796, wide);
    expect(heldView({ ...step, y: step.y - 300, x: step.x + 50 }, step, step, box, wide)).toEqual({
      ...step,
      y: step.y - 300,
    });
    expect(heldView({ ...step, y: step.y + 300 }, step, step, box, wide)).toEqual(step);
    expect(heldView({ ...step, y: -9999 }, step, step, box, wide).y).toBe(24 + 796 - 4000);
  });

  it('ignores a move to another zoom, keeping where the page was', () => {
    const box = { x: 0, y: 0, width: 375, height: 4000 };
    const step = viewOfStep(box, 796, wide);
    const now = { ...step, y: step.y - 300 };
    expect(heldView({ x: 5, y: 5, z: 0.2 }, now, step, box, wide)).toEqual(now);
  });

  it('keeps a page at the step’s zoom within its ends when the move is to another zoom', () => {
    const box = { x: 0, y: 0, width: 375, height: 4000 };
    const step = viewOfStep(box, 796, wide);
    const stale = { x: step.x + 70, y: -9999, z: step.z };
    expect(heldView({ x: 5, y: 5, z: 0.2 }, stale, step, box, wide)).toEqual({ ...step, y: 24 + 796 - 4000 });
  });

  it('goes to the step where neither move is at its zoom', () => {
    const box = { x: 0, y: 0, width: 375, height: 4000 };
    const step = viewOfStep(box, 796, wide);
    expect(heldView({ x: 5, y: 5, z: 0.2 }, { x: 9, y: 9, z: 0.5 }, step, box, wide)).toEqual(step);
  });

  it('keeps a screen that fits where it is', () => {
    const box = { x: 0, y: 0, width: 300, height: 200 };
    const step = viewOfStep(box, 800, wide);
    expect(heldView({ ...step, y: step.y - 40 }, step, step, box, wide)).toEqual(step);
  });

  // The camera's spring keeps a zoom as its logarithm, which doesn't always give the same number back.
  it('takes a zoom that has been through the camera’s spring for the step’s own', () => {
    const area = stepArea({ width: 900, height: 1000 });
    const box = { x: 0, y: 0, width: 1440, height: 4000 };
    const step = viewOfStep(box, 900, area);
    const sprung = Math.exp(Math.log(step.z));
    expect(step.z).toBe(0.425);
    expect(sprung).not.toBe(step.z);
    const down = { ...step, y: step.y - 700, z: sprung };
    const asked = { ...down, y: down.y - 100 };
    expect(heldView(asked, down, step, box, area)).toEqual({ ...step, y: asked.y });
    expect(heldView({ x: 5, y: 5, z: 0.2 }, down, step, box, area)).toEqual({ ...step, y: down.y });
  });
});

describe('OwnMoves', () => {
  const box = { x: 0, y: 0, width: 375, height: 4000 };
  const step = viewOfStep(box, 796, wide);
  const down = { ...step, y: step.y - 1500 };
  // The board bringing something elsewhere into view: the step's zoom, panned far off.
  const elsewhere = { ...step, x: step.x - 5000, y: -156 };

  it('leaves a tall page where it is for a move that isn’t the step’s, at the step’s zoom too', () => {
    const moves = new OwnMoves();
    expect(heldView(moves.asked(elsewhere, down), down, step, box, wide)).toEqual(down);
  });

  it('takes the step’s own moves, and only while one is being made', () => {
    const moves = new OwnMoves();
    const scrolled = { ...down, y: down.y - 80 };
    moves.run(() => expect(moves.asked(scrolled, down)).toBe(scrolled));
    expect(moves.asked(scrolled, down)).toBe(down);
  });

  it('is nobody’s move again after one that threw', () => {
    const moves = new OwnMoves();
    expect(() =>
      moves.run(() => {
        throw new Error('no viewport');
      }),
    ).toThrow();
    expect(moves.asked(elsewhere, down)).toBe(down);
  });
});

describe('holeOf', () => {
  it('is the box in stage px', () => {
    const box = { x: 100, y: 200, width: 400, height: 600 };
    expect(holeOf(box, { x: 10, y: -20, z: 0.5 })).toEqual({ x: 60, y: 80, width: 200, height: 300 });
  });
});
