import { describe, expect, it } from 'vitest';
import type { Board } from './board.ts';
import { fitBeside, OUTLINE_INSET, viewForEntry } from './outlineFly.ts';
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
