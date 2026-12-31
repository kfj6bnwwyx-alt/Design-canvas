import { type CSSProperties, useSyncExternalStore } from 'react';
import type { Board } from '../model/board.ts';
import type { Size } from '../model/viewport.ts';
import { itemDrag, type Point } from './itemDrag.ts';

/** The board as it's drawn, with what's being dragged where it is now (itemDrag.ts): for what follows it. */
export function useShownBoard(board: Board): Board;
export function useShownBoard(board: Board | null): Board | null;
export function useShownBoard(board: Board | null): Board | null {
  useSyncExternalStore(itemDrag.subscribe, itemDrag.version);
  return board && itemDrag.shown(board);
}

/** The sizes screens are drawn at, while one's height is dragged: what follows it measures it from the board. */
export function useShownSizes(sizes: Record<string, Size>): Record<string, Size> {
  useSyncExternalStore(itemDrag.subscribe, itemDrag.version);
  return itemDrag.shownSizes(sizes);
}

/** A screen's height or a card's width while its edge is dragged, or null; only that one draws again on a move. */
export function useDragSize(id: string): number | null {
  return useSyncExternalStore(itemDrag.subscribe, () => itemDrag.sized(id));
}

/** Where this thing is drawn while it's dragged, or null; only something being dragged draws again on a move. */
export function useDragPlace(id: string): Point | null {
  return useSyncExternalStore(itemDrag.subscribe, () => itemDrag.placed(id));
}

/**
 * Moved from (x, y) to where it's dragged, by a transform on a layer of its own: the compositor moves it, with nothing
 * laid out or painted again. `transform` is what it has besides (a note's tilt).
 */
export function dragStyle(place: Point | null, x: number, y: number, transform = ''): CSSProperties {
  if (!place || (place.x === x && place.y === y)) return transform ? { transform } : {};
  return { transform: `translate(${place.x - x}px, ${place.y - y}px) ${transform}`.trim(), willChange: 'transform' };
}
