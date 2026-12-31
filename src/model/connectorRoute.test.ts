import { describe, expect, it } from 'vitest';
import { connectorRoute, middleOf, roundedPath } from './connectorRoute.ts';

describe('connectorRoute', () => {
  it('leaves each side straight out, and turns halfway between facing sides', () => {
    const route = connectorRoute({ a: { x: 0, y: 0 }, b: { x: 200, y: 100 }, fromSide: 'right', toSide: 'left' });
    expect(route).toEqual([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 200, y: 100 },
    ]);
  });

  it('stays straight when the sides already line up', () => {
    const route = connectorRoute({ a: { x: 0, y: 0 }, b: { x: 200, y: 0 }, fromSide: 'right', toSide: 'left' });
    expect(route).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
    ]);
  });

  it('makes one bend between sides at right angles', () => {
    const route = connectorRoute({ a: { x: 0, y: 0 }, b: { x: 200, y: 100 }, fromSide: 'right', toSide: 'top' });
    expect(route).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
    ]);
  });

  it('goes around when both ends leave the same way', () => {
    const route = connectorRoute({ a: { x: 0, y: 0 }, b: { x: 300, y: 0 }, fromSide: 'bottom', toSide: 'bottom' });
    expect(route).toEqual([
      { x: 0, y: 0 },
      { x: 0, y: 24 },
      { x: 300, y: 24 },
      { x: 300, y: 0 },
    ]);
  });

  it('never doubles back through a stub when sides face away', () => {
    const route = connectorRoute({ a: { x: 300, y: 0 }, b: { x: 0, y: 200 }, fromSide: 'right', toSide: 'left' });
    expect(route[1]).toEqual({ x: 324, y: 0 });
    expect(route[route.length - 2]).toEqual({ x: -24, y: 200 });
    expect(route).toHaveLength(6);
  });

  it('bends once on the way to a free end', () => {
    const route = connectorRoute({ a: { x: 0, y: 0 }, b: { x: 200, y: 100 }, fromSide: 'right' });
    expect(route).toEqual([
      { x: 0, y: 0 },
      { x: 200, y: 0 },
      { x: 200, y: 100 },
    ]);
  });

  it('keeps two ends for a line that has no length yet', () => {
    const at = { x: 5, y: 5 };
    expect(connectorRoute({ a: at, b: at })).toEqual([at, at]);
    expect(middleOf([at, at])).toEqual(at);
  });

  it('bends between two free ends too', () => {
    const route = connectorRoute({ a: { x: 0, y: 0 }, b: { x: 200, y: 100 } });
    expect(route.length).toBeGreaterThan(2);
    expect(route[0]).toEqual({ x: 0, y: 0 });
    expect(route[route.length - 1]).toEqual({ x: 200, y: 100 });
  });
});

describe('roundedPath and middleOf', () => {
  const route = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ];

  it('rounds corners, never by more than half a segment', () => {
    expect(roundedPath(route)).toBe('M0 0 L88 0 Q100 0 100 12 L100 100');
    expect(
      roundedPath([
        { x: 0, y: 0 },
        { x: 10, y: 0 },
        { x: 10, y: 100 },
      ]),
    ).toBe('M0 0 L5 0 Q10 0 10 5 L10 100');
  });

  it('finds the middle along the path, not between the ends', () => {
    expect(middleOf(route)).toEqual({ x: 100, y: 0 });
    expect(
      middleOf([
        { x: 0, y: 0 },
        { x: 0, y: 10 },
      ]),
    ).toEqual({ x: 0, y: 5 });
  });
});
