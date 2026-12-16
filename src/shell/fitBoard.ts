// Fitting the whole board with headings counted at the size they are drawn at (fitWithHeadings.ts).

import type { Board } from './board.ts';
import { boundsOf } from './boardLayout.ts';
import type { Size } from './camera.ts';
import { fitWithHeadings } from './fitWithHeadings.ts';
import type { Heights } from './shapes.ts';
import type { Box, View } from './viewport.ts';

/** The view that fits the whole board, headings and all, or null before there is a viewport or a board. */
export function fitBoard(
  board: Board,
  sizes: Record<string, Size>,
  fitting: (box: Box) => View | null,
  heights: Heights = {},
  extra: (box: Box | null) => Box | null = (box) => box,
): View | null {
  const without = board.headings?.length ? { ...board, headings: [] } : board;
  return fitWithHeadings(
    (z) => extra(boundsOf(board, sizes, heights, z)),
    fitting,
    extra(boundsOf(without, sizes, heights)),
  );
}
