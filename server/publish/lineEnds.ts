// Where each line's end on an element sits in its screen's picture, worked out when publishing, as comment pins are
// (pins.ts): only a picture taken here can say where the element was.

import type { Board, FrameModel } from '../../src/model/board.ts';
import { END_NAMES, elementEnd, endKey, shownPart } from '../../src/model/lineEnds.ts';
import { screenSize } from '../../src/model/publishedBoard.ts';
import { samePage } from '../../src/shared/paths.ts';
import type { PublishedEnd, ScreenSource } from '../../src/shared/published.ts';
import type { FoundElements } from './pins.ts';

/** The elements lines end on in a screen's page: what to look for when its picture is taken, by the end's key. */
export function endsToFind(board: Board, frame: FrameModel): { thread: string; selector: string }[] {
  return board.connectors.flatMap((c) =>
    END_NAMES.flatMap((which) => {
      const end = elementEnd(c, which);
      return end && end.item === frame.id && samePage(end.element.page, frame.path)
        ? [{ thread: endKey(c.id, which), selector: end.element.selector }]
        : [];
    }),
  );
}

const round = (n: number) => Math.round(n * 10) / 10;

/** Every end found in a picture, as the part of its element that's on the picture. */
export function publishedEnds(
  board: Board,
  sources: Record<string, ScreenSource>,
  found: FoundElements,
): PublishedEnd[] {
  return board.connectors.flatMap((c) =>
    END_NAMES.flatMap((which) => {
      const end = elementEnd(c, which);
      const frame = end && board.frames.find((f) => f.id === end.item);
      if (!end || !frame || sources[frame.id]?.kind !== 'image') return [];
      const rect = found[frame.id]?.[endKey(c.id, which)];
      const shown = rect && shownPart(rect, screenSize(frame));
      if (!shown) return [];
      const { x, y, width, height } = shown;
      return [
        { line: c.id, which, screen: frame.id, x: round(x), y: round(y), width: round(width), height: round(height) },
      ];
    }),
  );
}
