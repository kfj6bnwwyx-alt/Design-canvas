import { describe, expect, it } from 'vitest';
import { affineFrom, clampInto, endsFor, outsideBox, sideOf, toField, toScreen } from './dragSelect.ts';

/** Where a field `w` by `h`, scaled by `zoom`, turned by `deg` about its middle and put at (x, y) lands on screen. */
function placed(w: number, h: number, zoom: number, deg: number, x: number, y: number) {
  const t = (deg * Math.PI) / 180;
  const at = (px: number, py: number) => {
    const dx = (px - w / 2) * zoom;
    const dy = (py - h / 2) * zoom;
    return {
      x: x + (w / 2) * zoom + dx * Math.cos(t) - dy * Math.sin(t),
      y: y + (h / 2) * zoom + dx * Math.sin(t) + dy * Math.cos(t),
    };
  };
  return affineFrom(at(0, 0), at(w, 0), at(0, h), w, h);
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  expect(a.x).toBeCloseTo(b.x, 6);
  expect(a.y).toBeCloseTo(b.y, 6);
};

describe('the field’s map', () => {
  for (const zoom of [0.25, 1, 2.5]) {
    for (const deg of [0, -5, 37]) {
      it(`goes both ways at zoom ${zoom}, turned ${deg} degrees`, () => {
        const m = placed(220, 90, zoom, deg, 300, 200);
        for (const p of [
          { x: 0, y: 0 },
          { x: 220, y: 90 },
          { x: -40, y: 130 },
          { x: 110, y: 45 },
        ]) {
          const back = toField(m, toScreen(m, p));
          expect(back).not.toBeNull();
          if (back) near(back, p);
        }
      });
    }
  }

  it('puts a point level with a line, past the right edge, beside the line though the box around it is upright-bigger', () => {
    // A turned field's upright box is larger; a point past its right edge at the first line is still level with it.
    const m = placed(200, 90, 1, -5, 0, 0);
    const local = toField(m, toScreen(m, { x: 260, y: 10 }));
    expect(local && sideOf(local, 90)).toBe('level');
    expect(local && outsideBox(local, 200, 90)).toBe(true);
    const inside = local && clampInto(local, 200, 90);
    expect(inside?.x).toBe(199);
    expect(inside?.y).toBeCloseTo(10, 6);
  });

  it('has no way back for a field flattened to nothing', () => {
    expect(toField({ a: 0, b: 0, c: 0, d: 0, e: 0, f: 0 }, { x: 1, y: 1 })).toBeNull();
  });
});

describe('sides and clamping', () => {
  it('says above, below or level', () => {
    expect(sideOf({ x: 50, y: -1 }, 90)).toBe('above');
    expect(sideOf({ x: 50, y: 91 }, 90)).toBe('below');
    expect(sideOf({ x: 500, y: 40 }, 90)).toBe('level');
  });

  it('draws a point in past any edge, by the inset', () => {
    expect(clampInto({ x: 500, y: 40 }, 200, 90)).toEqual({ x: 199, y: 40 });
    expect(clampInto({ x: -5, y: 40 }, 200, 90, 4)).toEqual({ x: 4, y: 40 });
    const tiny = clampInto({ x: 9, y: 9 }, 1, 1);
    expect(Number.isFinite(tiny.x) && Number.isFinite(tiny.y)).toBe(true);
  });

  it('says when a point is out past the box', () => {
    expect(outsideBox({ x: 201, y: 10 }, 200, 90)).toBe(true);
    expect(outsideBox({ x: 200, y: 90 }, 200, 90)).toBe(false);
    expect(outsideBox({ x: 10, y: -1 }, 200, 90)).toBe(true);
  });
});

describe('endsFor: the press’s whole selection stays whichever way the drag goes', () => {
  it('holds the far end when the drag goes before it, the near end after it, and all of it within', () => {
    expect(endsFor(-1)).toEqual({ base: 'end', toCaret: true });
    expect(endsFor(1)).toEqual({ base: 'start', toCaret: true });
    expect(endsFor(0)).toEqual({ base: 'start', toCaret: false });
  });
});
