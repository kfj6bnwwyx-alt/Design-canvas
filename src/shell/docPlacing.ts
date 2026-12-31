// Cards for documents that have none, worked out before anything changes so that several placed at once don't land
// on each other and a document never gets a second card.

import { type Board, DOC_WIDTH, newId } from '../model/board.ts';
import { MAX_BOARD_DOCS } from '../model/boardParse.ts';
import type { Point } from '../model/shapes.ts';
import type { Size } from '../model/viewport.ts';
import type { DocPlacement } from '../shared/docPlacement.ts';
import { docSpot } from './docSpot.ts';

interface CardSpot extends Point {
  slug: string;
}

/**
 * Where each document gets its card, in turn, each one counted as on the board for the next. A document that has a
 * card already, or comes twice, is left out.
 */
export function cardsToPlace(
  board: Board,
  sizes: Record<string, Size>,
  placements: DocPlacement[],
  center: Point,
): CardSpot[] {
  const spots: CardSpot[] = [];
  let now = board;
  for (const { slug, about } of placements) {
    // A card past as many as a board keeps would be dropped on the next load, and a hidden one's flag with it.
    if ((now.docs ?? []).length >= MAX_BOARD_DOCS) break;
    if ((now.docs ?? []).some((d) => d.slug === slug)) continue;
    const spot = { slug, ...docSpot(now, sizes, about, center) };
    spots.push(spot);
    now = { ...now, docs: [...(now.docs ?? []), { id: newId('d'), ...spot, width: DOC_WIDTH.default }] };
  }
  return spots;
}
