// Pointing at a saved picture: where the pointer is in the picture's own px, at any zoom, and which recorded element is
// there. A picture is drawn to fill its screen, so its px and the screen's differ only by a scale (1 when the board
// was published from the same screen size, which it is unless the file was edited).

import { elementAt } from '../shared/elementMap.ts';
import type { ElementSnapshot } from '../shared/protocol.ts';

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** A screen's px per picture px. */
export const pictureScale = (screen: Size, picture: Size): number =>
  picture.width > 0 && screen.width > 0 ? screen.width / picture.width : 1;

/**
 * A point on the screen in the screen's own px, from the pointer: `rect` is where the screen is drawn on the page,
 * which the board's zoom makes bigger or smaller than the screen itself.
 */
export function screenSpot(client: Point, rect: Pick<DOMRect, 'left' | 'top' | 'width'>, screen: Size): Point {
  const scale = rect.width / screen.width || 1;
  return { x: (client.x - rect.left) / scale, y: (client.y - rect.top) / scale };
}

/** A point in the screen's px, in the picture's. */
export const toPicture = (at: Point, scale: number): Point => ({ x: at.x / scale, y: at.y / scale });

/** The recorded element under a point of the screen, if there is one. */
export function elementUnder(
  elements: ElementSnapshot[] | null,
  at: Point,
  screen: Size,
  picture: Size,
): ElementSnapshot | null {
  return elements ? elementAt(elements, toPicture(at, pictureScale(screen, picture))) : null;
}
