import { describe, expect, it } from 'vitest';
import { hasOutlineRoom, hasRoom, heldView, holeOf, stepArea, viewOfStep } from './stepView.ts';
import { MIN_ZOOM } from './viewport.ts';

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
});

describe('holeOf', () => {
  it('is the box in stage px', () => {
    const box = { x: 100, y: 200, width: 400, height: 600 };
    expect(holeOf(box, { x: 10, y: -20, z: 0.5 })).toEqual({ x: 60, y: 80, width: 200, height: 300 });
  });
});
