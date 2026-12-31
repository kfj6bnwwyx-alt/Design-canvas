import { useSyncExternalStore } from 'react';
import type { Board, Connector } from './board.ts';
import { type EndBoxes, endBoxes } from './lineEnds.ts';
import { type PinRectStore, statusOf } from './pins.ts';
import type { Size } from './viewport.ts';

/** Which of a line's ends have their element in view: redrawn when one is found or lost, not as pages scroll. */
export function useEndBoxes(board: Board, line: Connector, sizes: Record<string, Size>, rects: PinRectStore): EndBoxes {
  useSyncExternalStore(rects.subscribe, () => statusOf(rects.get()));
  return endBoxes(board, line, sizes, rects.get());
}
