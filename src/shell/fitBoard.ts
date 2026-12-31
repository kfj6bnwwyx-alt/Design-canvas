// Fitting the whole board with headings counted at the size they are drawn at (fitWithHeadings.ts).

import type { Board } from '../model/board.ts';
import { boundsOf } from '../model/boardLayout.ts';
import type { Heights } from '../model/shapes.ts';
import type { Box, Size, View } from '../model/viewport.ts';
import { fitWithHeadings } from './fitWithHeadings.ts';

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
