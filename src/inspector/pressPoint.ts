// A press the board replays into a page it never reached (`press-at`): the point comes from outside the page, so it is
// checked before anything is picked from it.

/** How long after a press the page heard a replay of one is taken for the same press and dropped. */
export const HEARD_WINDOW = 500;

/** Whether a point is a real spot of a window: finite numbers, inside its width and height. */
export function validPoint(x: unknown, y: unknown, width: number, height: number): boolean {
  if (typeof x !== 'number' || typeof y !== 'number') return false;
  return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x < width && y < height;
}
