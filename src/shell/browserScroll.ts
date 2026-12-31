import type { View } from '../model/viewport.ts';

/** The part of the stage this reads and writes. */
export type Scrolled = Pick<HTMLElement, 'scrollLeft' | 'scrollTop'>;

/**
 * Take back what the browser scrolled the stage by, which it does to show what is focused or typed in though the stage
 * has no scrollbars. The camera alone says where the board is, so a scroll left there would be added to every move after
 * it. It becomes a move of the camera's own (`pan`), so Tab still reaches what is out of sight, unless the camera is
 * `heading` somewhere already: then it's going to what was just added, and the scroll is only dropped.
 */
export function takeBrowserScroll(stage: Scrolled, heading: boolean, pan: (update: (v: View) => View) => void): void {
  const { scrollLeft: x, scrollTop: y } = stage;
  if (!x && !y) return;
  stage.scrollLeft = 0;
  stage.scrollTop = 0;
  if (!heading) pan((v) => ({ ...v, x: v.x - x, y: v.y - y }));
}
