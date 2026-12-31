import { memo } from 'react';
import type { View } from '../model/viewport.ts';
import { gridPlacement } from './gridLayer.ts';

/**
 * The board's dot grid, under everything on it. A layer of its own that the compositor moves on a pan, rather than a
 * background painted again for every frame; only a zoom, which changes the tile, paints it.
 */
export const StageGrid = memo(function StageGrid({ view }: { view: View }) {
  const { tile, x, y } = gridPlacement(view, window.devicePixelRatio || 1);
  return (
    <div
      className="stage-grid"
      aria-hidden="true"
      style={{ backgroundSize: `${tile}px ${tile}px`, transform: `translate(${x}px, ${y}px)` }}
    />
  );
});
