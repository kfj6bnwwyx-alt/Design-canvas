// A published screen is drawn as tall as its page measured on the canvas (`.canvas/fits.json`), not as its device is.

import type { Board } from '../../src/shell/board.ts';
import type { Fits } from '../../src/shell/fit.ts';

/**
 * The board with each screen that follows its page given the height its page measured, so every size the publisher and
 * the viewer work out (`screenSize`) is the one the canvas showed. A screen with a height of its own keeps it, and so
 * does one whose page has moved on since it was measured, or that can't be fitted: they stay at their device's height.
 */
export function withFittedHeights(board: Board, fits: Fits): Board {
  return {
    ...board,
    frames: board.frames.map((frame) => {
      const fit = fits[frame.id];
      if (frame.height !== undefined || fit?.path !== frame.path || typeof fit.height !== 'number') return frame;
      return { ...frame, height: fit.height };
    }),
  };
}
