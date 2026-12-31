// The box a copy takes on the board, to bring into view: the size the original was drawn at (duplicates.ts placed the
// copy by it), since the copy itself hasn't been drawn or measured yet.

import { type Board, type CanvasItem, NOTE_SIZE, sizeOf } from '../model/board.ts';
import { noteBox } from '../model/freeSpace.ts';
import { headingBox } from '../model/headings.ts';
import type { Heights } from '../model/shapes.ts';
import { type Box, LABEL_SPACE, type Size } from '../model/viewport.ts';
import type { Duplicate } from './duplicates.ts';

/** Where `copy` of `item` stands, as large as `item` is drawn (a screen's with its label). */
export function duplicateBox(
  copy: Duplicate,
  item: CanvasItem,
  board: Board | null,
  sizes: Record<string, Size>,
  heights: Heights,
): Box {
  if (copy.kind === 'heading') return headingBox(copy.heading);
  if (copy.kind === 'note') return noteBox(copy.note, heights[item.id] ?? NOTE_SIZE.height);
  const source = board?.frames.find((f) => f.id === item.id) ?? copy.frame;
  const size = sizeOf(source, sizes);
  return { x: copy.frame.x, y: copy.frame.y - LABEL_SPACE, width: size.width, height: size.height + LABEL_SPACE };
}
