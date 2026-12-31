import { describe, expect, it } from 'vitest';
import type { View } from '../model/viewport.ts';
import { type PanelSeen, shiftedView, shiftFor, uncoveredView } from './panelShift.ts';

const view: View = { x: 400, y: 50, z: 0.5 };
/** The stage as it is once the panel has moved. */
const room = { width: 880, height: 700 };
/** A screen whose box on the stage, before the move, starts `left` px in and is `width` px wide. */
const screen = (left: number, width = 200, top = 100) => ({
  x: (left - view.x) / view.z,
  y: (top - view.y) / view.z,
  width: width / view.z,
  height: 400,
});

describe('shiftedView', () => {
  it('keeps each screen at its place on the window where all are clear of the panel', () => {
    expect(shiftedView(view, 320, [screen(400), screen(700, 150)], room)).toEqual({ ...view, x: 80 });
  });

  it('slides by as much as a screen is under the panel', () => {
    // 100 px under: it started 220 in, and the edge came 320.
    expect(shiftedView(view, 320, [screen(220), screen(500)], room).x).toBe(80 + 100);
  });

  it('slides for a screen the panel covers whole', () => {
    expect(shiftedView(view, 320, [screen(50)], room).x).toBe(80 + 270);
  });

  it('never slides as the panel goes', () => {
    expect(shiftedView(view, -320, [screen(20), screen(-50)], room)).toEqual({ ...view, x: 720 });
  });

  it('moves nothing for a screen out of view to the left, or cut by the edge already', () => {
    expect(shiftedView(view, 320, [screen(-600), screen(-50)], room).x).toBe(80);
  });

  it('moves nothing for a screen above or below the stage', () => {
    expect(shiftedView(view, 320, [screen(220, 200, -600), screen(220, 200, 900)], room).x).toBe(80);
  });

  it('lines the left edge of a screen wider than the stage up with the stage’s', () => {
    // 220 px under: what's cut is its right side.
    expect(shiftedView(view, 320, [screen(100, 900)], room).x).toBe(80 + 220);
  });

  it('slides no further than keeps the chosen screen whole on the right', () => {
    // 1150 to 1190 before, so 830 to 870 after: 10 px to spare.
    const chosen = screen(1150, 40);
    expect(shiftedView(view, 320, [screen(220), chosen], { ...room, chosen }).x).toBe(80 + 10);
  });

  it('is not held back by a chosen screen the right edge already cuts', () => {
    const chosen = screen(1150, 200);
    expect(shiftedView(view, 320, [screen(220), chosen], { ...room, chosen }).x).toBe(180);
  });

  it('is not held back by a chosen screen out of sight on the right, or wider than the stage', () => {
    for (const chosen of [screen(1400), screen(400, 900)])
      expect(shiftedView(view, 320, [screen(220)], { ...room, chosen }).x).toBe(180);
  });
});

describe('shiftFor', () => {
  const at: PanelSeen = { claude: false, hidden: false, stepping: false, settled: true };

  it('shifts as the panel comes or goes, and not otherwise', () => {
    expect(shiftFor(at, { ...at, claude: true })).toBe('shift');
    expect(shiftFor({ ...at, claude: true }, at)).toBe('shift');
    expect(shiftFor(at, at)).toBe('none');
  });

  it('leaves the board to the fit as the interface hides or shows, and to step through', () => {
    const open = { ...at, claude: true };
    expect(shiftFor(open, { ...at, hidden: true })).toBe('none');
    expect(shiftFor({ ...at, hidden: true }, open)).toBe('none');
    const stepping = { ...at, hidden: true, stepping: true };
    expect(shiftFor(stepping, { ...stepping, claude: true })).toBe('none');
    expect(shiftFor(stepping, open)).toBe('none');
  });

  it('shifts for a yes that brings the panel over a hidden interface', () => {
    expect(shiftFor({ ...at, hidden: true }, { ...at, hidden: true, claude: true })).toBe('shift');
  });

  it('knows the panel opening by itself as it settles', () => {
    expect(shiftFor({ ...at, settled: false }, { ...at, claude: true })).toBe('settle');
  });
});

describe('uncoveredView', () => {
  it('leaves a screen that is whole where it is', () => {
    expect(uncoveredView(view, screen(100), room)).toBeNull();
  });

  it('brings one cut at a side into view by the least move, and never up or down', () => {
    expect(uncoveredView(view, screen(800), room)).toEqual({ ...view, x: view.x - 120 });
    expect(uncoveredView(view, screen(-50), room)).toEqual({ ...view, x: view.x + 50 });
    expect(uncoveredView(view, screen(100, 200, -200), room)).toBeNull();
    expect(uncoveredView(view, screen(800, 200, 600), room)?.y).toBe(view.y);
  });

  it('shows the left edge of one too wide for the stage', () => {
    expect(uncoveredView(view, screen(264, 1152), room)).toEqual({ ...view, x: view.x - 264 });
  });
});
