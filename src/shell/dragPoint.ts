import type { View } from './viewport.ts';

export interface ClientPoint {
  x: number;
  y: number;
}

/** Where the board's page is on the window. */
export interface StageOrigin {
  left: number;
  top: number;
}

/**
 * How far a drag has gone on the board, in world px: from where it was pressed, under the view then, to where the
 * pointer is now, under the view now, so a pan or a zoom mid-drag keeps the thing under the pointer. With the view as
 * it was, it's the pointer's move over the zoom, exactly as before.
 */
export function dragDelta(
  start: { at: ClientPoint; view: View },
  now: { at: ClientPoint; view: View },
  stage: StageOrigin,
): ClientPoint {
  const a = start.view;
  const b = now.view;
  if (a.x === b.x && a.y === b.y && a.z === b.z) {
    return { x: (now.at.x - start.at.x) / b.z, y: (now.at.y - start.at.y) / b.z };
  }
  const world = (p: ClientPoint, v: View) => ({
    x: (p.x - stage.left - v.x) / v.z,
    y: (p.y - stage.top - v.y) / v.z,
  });
  const from = world(start.at, a);
  const to = world(now.at, b);
  return { x: to.x - from.x, y: to.y - from.y };
}
