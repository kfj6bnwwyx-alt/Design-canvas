import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { fitBeside, OUTLINE_INSET, panClearOfOutline, shownPart, viewForEntry, viewShowing } from './outlineFly.ts';
import type { Box, View } from './viewport.ts';

/** A stage 1000 wide with 40 px of padding, as `fitRect` would make it, never zoomed in past 1. */
const fitTo = (box: Box): View => {
  const z = Math.min(1, (1000 - 80) / box.width, (600 - 80) / box.height);
  return { x: 40 - box.x * z, y: 40 - box.y * z, z };
};

describe('fitBeside', () => {
  it('leaves what the panel covers clear of the item', () => {
    const box = { x: 0, y: 0, width: 800, height: 300 };
    const v = fitBeside(fitTo, box, 276) as View;
    // The item's left edge, on screen, is right of the panel.
    expect(box.x * v.z + v.x).toBeGreaterThanOrEqual(276 - 2);
    // And its right edge is still on the stage.
    expect((box.x + box.width) * v.z + v.x).toBeLessThanOrEqual(1000);
  });

  it('is null when there is no stage to fitTo to', () => {
    expect(fitBeside(() => null, { x: 0, y: 0, width: 1, height: 1 }, 276)).toBeNull();
  });
});

describe('viewForEntry', () => {
  const board: Board = {
    frames: [{ id: 'f', path: '/', device: 'Laptop', x: 100, y: 100 }],
    notes: [],
    connectors: [],
  };

  it('fits the screen the entry is', () => {
    const v = viewForEntry({ kind: 'screen', id: 'f', label: 'Laptop' }, board, {}, fitTo);
    expect(v).not.toBeNull();
  });

  it('is null for an entry that is no longer on the board', () => {
    expect(viewForEntry({ kind: 'note', id: 'gone', label: '' }, board, {}, fitTo)).toBeNull();
    expect(OUTLINE_INSET).toBeGreaterThan(0);
  });
});

describe('panClearOfOutline', () => {
  const screen = (x: number): Box => ({ x, y: 0, width: 400, height: 300 });

  it('pans the board right so the screen under the panel clears it, and nothing else', () => {
    const view = { x: 20, y: 7, z: 0.5 };
    const to = panClearOfOutline(view, [screen(0), screen(2000)], 276) as View;
    expect(to.z).toBe(0.5);
    expect(to.y).toBe(7);
    expect(0 * to.z + to.x).toBe(276);
  });

  it('follows the leftmost of several screens under the panel', () => {
    const to = panClearOfOutline({ x: 0, y: 0, z: 1 }, [screen(100), screen(10)], 276) as View;
    expect(10 + to.x).toBe(276);
  });

  it('leaves the view alone when no screen is under the panel, or one is wholly off to the left', () => {
    expect(panClearOfOutline({ x: 0, y: 0, z: 1 }, [screen(300)], 276)).toBeNull();
    expect(panClearOfOutline({ x: -900, y: 0, z: 1 }, [screen(0)], 276)).toBeNull();
    expect(panClearOfOutline({ x: 0, y: 0, z: 1 }, [], 276)).toBeNull();
  });
});

describe('viewShowing', () => {
  const stage = { width: 1000, height: 600 };
  const view = { x: 0, y: 0, z: 0.5 };

  it('is null for a box in sight already', () => {
    expect(viewShowing(view, { x: 700, y: 100, width: 200, height: 200 }, stage, 276)).toBeNull();
  });

  it('moves only sideways for a box off the right edge', () => {
    expect(viewShowing(view, { x: 2400, y: 100, width: 200, height: 200 }, stage, 276)).toEqual({
      x: -300,
      y: 0,
      z: 0.5,
    });
  });

  it('moves a box under the panel clear of it', () => {
    expect(viewShowing(view, { x: 100, y: 100, width: 200, height: 200 }, stage, 276)).toEqual({
      x: 226,
      y: 0,
      z: 0.5,
    });
  });

  it('moves down for a box above the stage, and up for one below it', () => {
    expect(viewShowing(view, { x: 700, y: -200, width: 100, height: 100 }, stage, 276)?.y).toBe(100);
    expect(viewShowing(view, { x: 700, y: 1400, width: 100, height: 100 }, stage, 276)?.y).toBe(-150);
  });

  it('lines up the top left of a box larger than the room', () => {
    expect(viewShowing(view, { x: 1000, y: 400, width: 3000, height: 3000 }, stage, 276)).toEqual({
      x: -224,
      y: -200,
      z: 0.5,
    });
  });
});

describe('shownPart', () => {
  const screen: Box = { x: 100, y: 100, width: 400, height: 800 };

  it('is the box where it is inside the screen, and only the part inside where it sticks out', () => {
    expect(shownPart({ x: 150, y: 150, width: 50, height: 50 }, screen)).toEqual({
      x: 150,
      y: 150,
      width: 50,
      height: 50,
    });
    expect(shownPart({ x: 450, y: 800, width: 200, height: 300 }, screen)).toEqual({
      x: 450,
      y: 800,
      width: 50,
      height: 100,
    });
  });

  it('is the nearest edge for one scrolled out of the screen, so the board never pans beside it', () => {
    expect(shownPart({ x: 150, y: 4000, width: 50, height: 50 }, screen)).toEqual({
      x: 150,
      y: 900,
      width: 50,
      height: 0,
    });
    expect(shownPart({ x: -300, y: -500, width: 50, height: 50 }, screen)).toEqual({
      x: 100,
      y: 100,
      width: 0,
      height: 0,
    });
  });
});
