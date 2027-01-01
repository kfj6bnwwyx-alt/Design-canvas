// A click on a screen that its page never heard. While the board moves under the pointer, Chrome can aim a press at the
// frame's own element on the board, or at the box around it, rather than into the page. A press the page hears stays in
// its frame, so one seen here has no twin. The canvas has a last-seen snapshot's page do what was asked
// (shell/snapshotPress.ts); a published page is never asked to act at a point nobody pointed at in it
// (shared/viewMessages.ts), so the board does what it can by itself.

import { type Point, screenSpot } from './pictureSpot.ts';

export interface UnheardClick {
  screen: string;
  /** In the screen's px, and on the screen though the board may have moved it on since. */
  at: Point;
}

const within = (n: number, most: number) => Math.min(Math.max(n, 0), most);

/** The screen's box and frame a click landed on: on either, but not on anything else in the box, such as its label. */
function screenHit(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return null;
  const box = target.closest<HTMLElement>('[data-screen-id]');
  const frame = box?.querySelector('iframe');
  return box && frame && (target === frame || target === box) ? { box, frame } : null;
}

/** The screen whose frame a click on the board landed on, and where, or null for any other click. */
export function unheardClick(e: { target: EventTarget | null; clientX: number; clientY: number }): UnheardClick | null {
  const hit = screenHit(e.target);
  if (!hit) return null;
  const size = { width: hit.frame.clientWidth, height: hit.frame.clientHeight };
  const { x, y } = screenSpot({ x: e.clientX, y: e.clientY }, hit.frame.getBoundingClientRect(), size);
  return { screen: hit.box.dataset.screenId ?? '', at: { x: within(x, size.width), y: within(y, size.height) } };
}
