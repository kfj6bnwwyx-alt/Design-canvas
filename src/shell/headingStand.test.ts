import { describe, expect, it } from 'vitest';
import type { FrameModel, Heading } from './board.ts';
import { gapsOverScreens } from './headingStand.ts';
import { headingBoxAt, liftAt, restHeight } from './headings.ts';
import { drawnBox } from './headingYield.ts';

const screen = (x: number, y: number): FrameModel => ({ id: `f${x}`, path: '/', device: 'Laptop', x, y });
const h = (id: string, x: number, y: number, more: Partial<Heading> = {}): Heading => ({
  id,
  x,
  y,
  text: 'Alpha',
  size: 'm',
  ...more,
});

describe('restHeight', () => {
  it('is as tall as the heading is drawn at its own size, with its second line', () => {
    expect(restHeight({ size: 'm' })).toBeCloseTo(72 * 1.1, 5);
    expect(restHeight({ size: 'm', sub: 'Plans' })).toBeCloseTo(72 * 1.1 + 72 * 0.42 * 1.4, 5);
  });
});

describe('gapsOverScreens', () => {
  const bottom = restHeight({ size: 'm' });

  it('is the room between a heading and the top of the screen under it', () => {
    expect(gapsOverScreens([h('a', 0, 0)], [screen(0, bottom + 30)])).toEqual({ a: expect.closeTo(30, 5) });
  });

  it('takes the nearest screen under it', () => {
    const gaps = gapsOverScreens([h('a', 0, 0)], [screen(0, 900), screen(100, bottom + 30)]);
    expect(gaps.a).toBeCloseTo(30, 5);
  });

  it('leaves out a screen beside it, above it, or one it already lies on', () => {
    expect(gapsOverScreens([h('a', 0, 0)], [screen(5000, 500)])).toEqual({});
    expect(gapsOverScreens([h('a', 0, 2000)], [screen(0, 0)])).toEqual({});
    expect(gapsOverScreens([h('a', 0, 500)], [screen(0, 400)])).toEqual({});
  });

  it('counts a right-aligned heading to the left of its point', () => {
    expect(gapsOverScreens([h('a', 0, 0, { align: 'right' })], [screen(10, 500)])).toEqual({});
    expect(gapsOverScreens([h('a', 100, 0, { align: 'right' })], [screen(0, 500)]).a).toBeGreaterThan(0);
  });
});

describe('liftAt', () => {
  it('is nothing at 100%, whatever the gap, and for a heading over no screen', () => {
    for (const gap of [0, 10, 24, 200]) expect(liftAt(gap, 1)).toBe(0);
    expect(liftAt(undefined, 0.1)).toBe(0);
  });

  it('raises a close heading above the screen’s name far out, and leaves a far one', () => {
    // At 10% a name is 240 world px of the board above its screen.
    expect(liftAt(10, 0.1)).toBeCloseTo(216, 5);
    expect(liftAt(100, 0.1)).toBeCloseTo(140, 5);
    expect(liftAt(300, 0.1)).toBe(0);
  });
});

describe('the measured box follows where a grown heading stands', () => {
  const put = h('a', 0, 100);

  it('keeps its bottom edge for a yield, and is where it was put at 100%', () => {
    expect(drawnBox(put, 1).y).toBeCloseTo(100, 5);
    const far = drawnBox(put, 0.1);
    expect(far.y + far.height).toBeCloseTo(100 + restHeight(put), 5);
  });

  it('is raised by the screen’s name where it stands close over one', () => {
    const far = drawnBox({ ...put, gap: 10 }, 0.1);
    expect(far.y + far.height).toBeCloseTo(100 + restHeight(put) - 216, 5);
  });

  it('is fitted the same way', () => {
    const far = headingBoxAt(put, 0.1, 10);
    expect(far.y + far.height).toBeCloseTo(100 + restHeight(put) - 216, 5);
    expect(headingBoxAt(put, 1).y).toBe(100);
  });
});
