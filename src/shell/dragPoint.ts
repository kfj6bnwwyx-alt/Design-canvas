import type { View } from '../model/viewport.ts';
import { viewMoved } from './clickSlop.ts';

export interface ClientPoint {
  x: number;
  y: number;
}

/** A pointer at a moment of a drag: where it is, the board's view, and where the board's page is on the window. */
export interface Spot {
  at: ClientPoint;
  view: View;
  stage: { left: number; top: number };
}

/**
 * The view as it lies on the window. A panel coming moves the board's page and the view by as much the other way, which
 * leaves the board where it was.
 */
const onWindow = ({ view, stage }: Spot): View => ({ x: view.x + stage.left, y: view.y + stage.top, z: view.z });

/** Whether the board is not where it was on the window. */
export const boardMoved = (was: Spot, now: Spot): boolean => viewMoved(onWindow(was), onWindow(now));

/**
 * How far a drag has gone on the board, in world px: from where it was pressed, on the board as it lay then, to where
 * the pointer is now, on the board as it lies now, so a pan or a zoom mid-drag keeps the thing under the pointer. With
 * the board where it was, it's the pointer's move over the zoom.
 */
export function dragDelta(start: Spot, now: Spot): ClientPoint {
  if (!boardMoved(start, now)) {
    return { x: (now.at.x - start.at.x) / now.view.z, y: (now.at.y - start.at.y) / now.view.z };
  }
  const world = (p: ClientPoint, v: View) => ({ x: (p.x - v.x) / v.z, y: (p.y - v.y) / v.z });
  const from = world(start.at, onWindow(start));
  const to = world(now.at, onWindow(now));
  return { x: to.x - from.x, y: to.y - from.y };
}
