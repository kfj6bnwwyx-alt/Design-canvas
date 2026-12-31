import { describe, expect, it } from 'vitest';
import { deviceForWidth, drawnFrom, drawnLabel, snapDrawn } from './drawnSize.ts';

const at = (x: number, y: number) => ({ x, y });

describe('deviceForWidth', () => {
  it.each([
    [0, 'Mobile'],
    [579, 'Mobile'],
    [580, 'Tablet'],
    [1024, 'Tablet'],
    [1025, 'Laptop'],
    [1360, 'Laptop'],
    [1361, 'Desktop'],
    [5000, 'Desktop'],
  ])('%i px wide is %s', (width, name) => {
    expect(deviceForWidth(width).name).toBe(name);
  });
});

describe('snapDrawn', () => {
  it('takes the nearest device’s width and keeps a height of its own', () => {
    const drawn = snapDrawn(at(10, 20), at(10 + 700, 20 + 640), 1);
    expect(drawn).toMatchObject({ device: 'Tablet', height: 640, box: { x: 10, y: 20, width: 768, height: 640 } });
    expect(drawn.tooSmall).toBe(false);
  });

  it.each([
    ['down and right', 1, 1, { x: 100, y: 100 }],
    ['down and left', -1, 1, { x: -290, y: 100 }],
    ['up and right', 1, -1, { x: 100, y: -200 }],
    ['up and left', -1, -1, { x: -290, y: -200 }],
  ])('grows %s from the pressed corner', (_, sx, sy, corner) => {
    const drawn = snapDrawn(at(100, 100), at(100 + sx * 400, 100 + sy * 300), 1);
    expect(drawn.box).toEqual({ ...corner, width: 390, height: 300 });
  });

  it('follows the page when let go within 16 screen px of the device’s height', () => {
    expect(snapDrawn(at(0, 0), at(390, 844 + 16), 1).height).toBeUndefined();
    expect(snapDrawn(at(0, 0), at(390, 844 - 16), 1).box.height).toBe(844);
    expect(snapDrawn(at(0, 0), at(390, 844 + 17), 1).height).toBe(861);
  });

  it('measures that 16 px on screen, whatever the zoom', () => {
    // At 25%, 16 screen px are 64 world px.
    expect(snapDrawn(at(0, 0), at(390, 844 + 64), 0.25).height).toBeUndefined();
    expect(snapDrawn(at(0, 0), at(390, 844 + 65), 0.25).height).toBe(909);
    // At 200% they are 8.
    expect(snapDrawn(at(0, 0), at(390, 844 + 9), 2).height).toBe(853);
  });

  it('keeps a free height within what a screen can be', () => {
    expect(snapDrawn(at(0, 0), at(390, 60), 1).height).toBe(200);
    expect(snapDrawn(at(0, 0), at(390, 90_000), 1).height).toBe(20_000);
  });

  it.each([
    ['narrow', at(23, 300), 1, true],
    ['short', at(300, 23), 1, true],
    ['big enough', at(24, 24), 1, false],
    ['big enough on screen when zoomed in', at(12, 12), 2, false],
    ['small on screen when zoomed out', at(200, 200), 0.1, true],
  ])('tells a drag that is %s', (_, to, z, tooSmall) => {
    expect(snapDrawn(at(0, 0), to, z).tooSmall).toBe(tooSmall);
  });
});

describe('drawnLabel', () => {
  it('says the device and the size the screen will be', () => {
    expect(drawnLabel(snapDrawn(at(0, 0), at(768, 1024), 1))).toBe('Tablet · 768 × 1024');
    expect(drawnLabel(snapDrawn(at(0, 0), at(768, 640), 1))).toBe('Tablet · 768 × 640');
  });
});

describe('drawnFrom', () => {
  it('is a screen of this size with its top left at the point', () => {
    expect(drawnFrom({ x: 10.4, y: 20 }, { device: 'Mobile' })).toEqual({
      box: { x: 10, y: 20, width: 390, height: 844 },
      device: 'Mobile',
    });
    expect(drawnFrom({ x: 0, y: 0 }, { device: 'Tablet', height: 640 })).toEqual({
      box: { x: 0, y: 0, width: 768, height: 640 },
      device: 'Tablet',
      height: 640,
    });
  });
});
