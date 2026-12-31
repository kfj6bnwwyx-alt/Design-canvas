import { describe, expect, it } from 'vitest';
import { drawnBox } from '../shell/headingYield.ts';
import { type FrameModel, type Heading, NOTE_OVERHANG, NOTE_TILTED } from './board.ts';
import { lineEm } from './headingMeasure.ts';
import { gapsOverScreens, standsOf } from './headingStand.ts';
import { cappedFont, dropAt, headingBoxAt, liftAt, restHeight } from './headings.ts';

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

describe('standsOf', () => {
  const around = (heading: Heading, more: Partial<Parameters<typeof standsOf>[0]> = {}) =>
    standsOf({ headings: [heading], frames: [], notes: [], docs: [], ...more }).a;
  const rest = restHeight({ size: 'm' });
  const note = (x: number, y: number) => ({ id: 'n', x, y, runs: [] });

  it('measures the room from a heading’s bottom edge to what ends above it, a note, a card or a screen', () => {
    expect(around(h('a', 0, 500), { notes: [note(0, 100)] })?.room).toBeCloseTo(
      500 + rest - 100 + NOTE_OVERHANG.y - NOTE_TILTED.height,
      5,
    );
    expect(around(h('a', 0, 500), { docs: [{ id: 'd', x: 0, y: 0, slug: 'd', width: 300 }] })?.room).toBeCloseTo(
      500 + rest - 220,
      5,
    );
    expect(around(h('a', 0, 1000), { frames: [screen(0, 0)] })?.room).toBeCloseTo(1000 + rest - 800, 5);
  });

  it('leaves out what is beside or below, what it was put over, and what it grows away from', () => {
    expect(around(h('a', 0, 500), { notes: [note(0, 900)] })).toBeUndefined();
    expect(around(h('a', 0, 500), { notes: [note(0, 400)] })).toBeUndefined();
    expect(around(h('a', 1000, 500), { notes: [note(0, 100)] })).toBeUndefined();
    expect(around(h('a', 0, 500, { align: 'right' }), { notes: [note(100, 100)] })).toBeUndefined();
  });

  it('says how large the type may be before it reaches what is off to the side', () => {
    const stand = around(h('a', 0, 500), { notes: [note(600, 100)] });
    expect(stand?.reach).toBeCloseTo((600 - NOTE_OVERHANG.x) / lineEm('Alpha'), 5);
  });

  it('stops by what it would reach first', () => {
    const notes = [note(3000, 370), { ...note(0, 0), id: 'o' }];
    expect(around(h('a', 0, 500), { notes })?.room).toBeCloseTo(500 + rest + NOTE_OVERHANG.y - NOTE_TILTED.height, 5);
  });
});

describe('a heading with room under it', () => {
  const rest = restHeight({ size: 'm' });
  const at = (frames: FrameModel[]) =>
    standsOf({ headings: [h('a', 0, 1000)], frames: [screen(0, 0), ...frames], notes: [], docs: [] }).a;

  it('may go down as far as what is below, and nowhere over a screen', () => {
    expect(at([])?.under).toBeGreaterThan(100_000);
    expect(at([{ ...screen(0, 1000 + rest + 300), id: 'b' }])?.under).toBe(0);
    const stand = standsOf({
      headings: [h('a', 0, 1000)],
      frames: [screen(0, 0)],
      notes: [{ id: 'n', x: 0, y: 1500, runs: [] }],
      docs: [],
    }).a;
    expect(stand?.under).toBeCloseTo(1500 - NOTE_OVERHANG.y - 1000 - rest, 5);
  });

  it('keeps its floor and goes down', () => {
    const stand = { room: 220, under: 100_000 };
    expect(cappedFont({ size: 'm' }, 0.02, stand)).toBeCloseTo(1000, 5);
    expect(dropAt(1100, 0.02, stand)).toBeCloseTo(880, 5);
    expect(dropAt(100, 1, stand)).toBe(0);
  });
});

describe('cappedFont', () => {
  it('stops at what fits, keeps a readable size, and never goes under the heading’s own', () => {
    const at = { room: 220 };
    expect(cappedFont({ size: 'm' }, 0.1, at)).toBeCloseTo(200, 5);
    expect(cappedFont({ size: 'm' }, 0.02, at)).toBeCloseTo(11 / 0.02, 5);
    expect(cappedFont({ size: 'm' }, 1, at)).toBe(72);
    expect(cappedFont({ size: 'm' }, 0.02, {})).toBeCloseTo(20 / 0.02, 5);
  });
});
